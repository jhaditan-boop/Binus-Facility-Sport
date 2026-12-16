import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma, withSqliteRetry } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";
import {
  diffDaysWib,
  formatWibDate,
  generateTimeSlots,
  getCurrentOperatingSlot,
  getWibDayOfWeek,
  intervalsOverlap,
  isWithinCheckInWindow,
  parseWibDateTimeMs,
} from "@/lib/time";
import { getHallOperatingConfigForDate } from "@/lib/services/availability";

export const HALL_MULTIFUNCTION_CONFLICT_MSG =
  "Slot ini sudah dipakai untuk lapangan lain karena hall bersifat multifungsi.";

export class DomainError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    code = "DOMAIN_ERROR",
    extra?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function generateBookingId(bookingDate: string): string {
  const compact = bookingDate.replaceAll("-", "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `BNS-${compact}-${rand}`;
}

function generateQrToken(): string {
  return `QR-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

export async function syncActiveBookingCount(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  const count = await tx.reservation.count({
    where: {
      userId,
      status: { in: ["Confirmed", "CheckedIn", "PendingValidation"] },
    },
  });
  await tx.registeredUser.updateMany({
    where: { userId },
    data: { activeBookingCount: count },
  });
}

/**
 * UC-3: Reserve Sports Facility (BR #1, #2, #3, #5, #7)
 * Memakai transaksi atomik + unique constraint activeSlotKey & activeUserSlotKey
 * agar bebas double booking bahkan saat 100 permintaan dikirim bersamaan.
 */
export async function createReservationAtomic(params: {
  userId: string;
  facilityId: string;
  bookingDate: string;
  startTime: string;
}) {
  const { userId, facilityId, bookingDate, startTime } = params;

  const user = await prisma.user.findUnique({
    where: { userId },
    include: { registeredUser: true },
  });
  if (!user || !user.isActive || !user.registeredUser) {
    throw new DomainError(
      "Hanya civitas aktif BINUS @Malang yang diizinkan",
      403,
      "BR4_FORBIDDEN"
    );
  }

  const facility = await prisma.sportsFacility.findUnique({
    where: { facilityId },
  });
  if (!facility) {
    throw new DomainError("Lapangan tidak ditemukan.", 404, "NOT_FOUND");
  }
  if (facility.status === "Maintenance") {
    throw new DomainError(
      "Lapangan sedang dalam status Maintenance dan tidak dapat dipesan.",
      409,
      "FACILITY_MAINTENANCE"
    );
  }

  const dayOfWeek = getWibDayOfWeek(bookingDate);
  const schedule = await prisma.operatingSchedule.findUnique({
    where: { facilityId_dayOfWeek: { facilityId, dayOfWeek } },
  });

  const openTime = schedule?.openTime ?? "06:00";
  const closeTime = schedule?.closeTime ?? "19:00";
  const slotDurationMin = schedule?.slotDurationMin ?? 60;
  const maxAdvanceDays = schedule?.maxAdvanceDays ?? 3;

  const todayWib = formatWibDate();
  const deltaDays = diffDaysWib(todayWib, bookingDate);
  if (deltaDays < 0 || deltaDays > maxAdvanceDays) {
    throw new DomainError(
      `Tanggal bermain harus antara hari ini sampai maksimal H-${maxAdvanceDays}.`,
      400,
      "OUTSIDE_ADVANCE_WINDOW"
    );
  }

  const validSlots = generateTimeSlots(openTime, closeTime, slotDurationMin);
  const targetSlot = validSlots.find((s) => s.startTime === startTime);
  if (!targetSlot) {
    throw new DomainError(
      `Slot waktu harus berada dalam jam operasional ${openTime}-${closeTime} WIB (durasi ${slotDurationMin} menit).`,
      400,
      "INVALID_SLOT"
    );
  }

  const slotStartMs = parseWibDateTimeMs(bookingDate, targetSlot.startTime);
  const slotEndMs = parseWibDateTimeMs(bookingDate, targetSlot.endTime);
  if (Date.now() >= slotEndMs) {
    throw new DomainError("Slot waktu yang dipilih sudah terlewat.", 400, "PAST_SLOT");
  }
  // Jangan izinkan booking reguler jika jendela check-in sudah lewat jauh kecuali slot belum selesai?
  // Jika masih sebelum slotEndMs, cek apakah sudah lewat batas toleransi startTime + toleranceMin; tetap boleh via walk-in, tapi untuk booking reguler:
  if (Date.now() > slotStartMs) {
    throw new DomainError(
      "Jam mulai slot ini sudah berjalan. Gunakan Quick Walk-In Booking di kiosk GOR jika tersedia.",
      400,
      "SLOT_ALREADY_STARTED"
    );
  }

  // Format kunci aktif seluruh Sports Hall (bookingDate|startTime): perluasan BR #3 ruang multifungsi
  const activeSlotKey = `${bookingDate}|${targetSlot.startTime}`;
  const activeUserSlotKey = `${userId}|${bookingDate}|${targetSlot.startTime}`;

  let created;
  try {
    created = await withSqliteRetry(() =>
      prisma.$transaction(async (tx) => {
        // Blokir acara kampus / UKM menutup semua lapangan pada slot tersebut
        const dayBlocks = await tx.scheduleBlock.findMany({
          where: { blockDate: bookingDate },
        });
        const block = dayBlocks.find((b) =>
          intervalsOverlap(targetSlot.startTime, targetSlot.endTime, b.startTime, b.endTime)
        );
        if (block) {
          throw new DomainError(
            `Slot tidak tersedia karena seluruh hall diblokir untuk kegiatan: ${block.reason}`,
            409,
            "SLOT_BLOCKED"
          );
        }

        // Cek BR #5 lebih dulu: pengguna tidak boleh punya reservasi aktif di jam sama
        const userConflict = await tx.reservation.findUnique({
          where: { activeUserSlotKey },
          include: { facility: true },
        });
        if (userConflict) {
          throw new DomainError(
            `Anda sudah memiliki reservasi aktif pada jam yang sama di ${userConflict.facility.facilityName} (${userConflict.bookingDate} ${userConflict.startTime}-${userConflict.endTime} WIB).`,
            409,
            "BR5_USER_CONFLICT",
            { conflictReservationId: userConflict.reservationId }
          );
        }

        // Cek BR #3 diperluas (hall multifungsi): satu tanggal + satu slot hanya boleh 1 reservasi aktif di seluruh lapangan
        const hallConflict = await tx.reservation.findUnique({
          where: { activeSlotKey },
          include: { facility: true },
        });
        if (hallConflict) {
          if (hallConflict.facilityId !== facilityId) {
            throw new DomainError(
              HALL_MULTIFUNCTION_CONFLICT_MSG,
              409,
              "BR3_HALL_CONFLICT",
              { occupiedByFacilityName: hallConflict.facility.facilityName }
            );
          }
          throw new DomainError(
            "Slot lapangan pada tanggal dan jam tersebut baru saja dipesan orang lain. Silakan pilih slot lain.",
            409,
            "BR3_COURT_CONFLICT"
          );
        }

        // Cek overlap rentang jam lintas lapangan bila durasi slot / jam buka diubah admin
        const dayActiveReservations = await tx.reservation.findMany({
          where: {
            bookingDate,
            status: { in: ["PendingValidation", "Confirmed", "CheckedIn"] },
          },
          include: { facility: true },
        });
        const overlapConflict = dayActiveReservations.find((r) =>
          intervalsOverlap(targetSlot.startTime, targetSlot.endTime, r.startTime, r.endTime)
        );
        if (overlapConflict) {
          if (overlapConflict.userId === userId) {
            throw new DomainError(
              `Anda sudah memiliki reservasi aktif pada rentang jam yang sama di ${overlapConflict.facility.facilityName}.`,
              409,
              "BR5_USER_CONFLICT",
              { conflictReservationId: overlapConflict.reservationId }
            );
          }
          if (overlapConflict.facilityId !== facilityId) {
            throw new DomainError(
              HALL_MULTIFUNCTION_CONFLICT_MSG,
              409,
              "BR3_HALL_CONFLICT",
              { occupiedByFacilityName: overlapConflict.facility.facilityName }
            );
          }
          throw new DomainError(
            "Slot lapangan pada rentang jam tersebut sudah terisi. Silakan pilih slot lain.",
            409,
            "BR3_COURT_CONFLICT"
          );
        }

        const reservationId = generateBookingId(bookingDate);
        const qrToken = generateQrToken();

        // State Machine: PendingValidation -> validasi lolos -> Confirmed
        const res = await tx.reservation.create({
          data: {
            reservationId,
            userId,
            facilityId,
            bookingDate,
            startTime: targetSlot.startTime,
            endTime: targetSlot.endTime,
            status: "Confirmed",
            qrToken,
            activeSlotKey,
            activeUserSlotKey,
          },
          include: {
            facility: true,
          },
        });

        await syncActiveBookingCount(tx, userId);
        return res;
      })
    );
  } catch (err) {
    if (err instanceof DomainError) throw err;
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const targets = String((err.meta as { target?: unknown })?.target ?? "");
      if (targets.includes("activeUserSlotKey")) {
        throw new DomainError(
          "Anda sudah memiliki reservasi aktif pada jam yang sama di lapangan lain.",
          409,
          "BR5_USER_CONFLICT"
        );
      }
      if (targets.includes("activeSlotKey")) {
        const winner = await prisma.reservation.findUnique({
          where: { activeSlotKey },
          include: { facility: true },
        });
        if (winner && winner.facilityId !== facilityId) {
          throw new DomainError(
            HALL_MULTIFUNCTION_CONFLICT_MSG,
            409,
            "BR3_HALL_CONFLICT",
            { occupiedByFacilityName: winner.facility.facilityName }
          );
        }
        throw new DomainError(
          "Slot lapangan baru saja dipesan oleh pengguna lain secara bersamaan. Jadwal dimuat ulang.",
          409,
          "BR3_COURT_CONFLICT"
        );
      }
      throw new DomainError(
        "Terjadi benturan kode transaksi. Silakan tekan Konfirmasi kembali.",
        409,
        "ID_COLLISION"
      );
    }
    throw err;
  }

  // Kirim konfirmasi & pengingat (Email + WhatsApp simulasi) + Audit Log
  await notificationSender.sendBulk([
    {
      userId,
      channel: "Email",
      title: `Konfirmasi Booking ${created.reservationId}`,
      message: `Reservasi ${created.facility.facilityName} pada ${bookingDate} pukul ${created.startTime}-${created.endTime} WIB berhasil dikonfirmasi. Kode QR: ${created.qrToken}.`,
    },
    {
      userId,
      channel: "WhatsApp",
      title: `Pengingat Jadwal ${created.facility.facilityName}`,
      message: `Jangan lupa check-in di kiosk Sports Hall BINUS @Malang pada ${bookingDate} mulai 15 menit sebelum ${created.startTime} WIB (toleransi ${schedule?.checkInToleranceMin ?? 15} menit).`,
    },
  ]);

  await recordAuditLog({
    userId,
    action: "RESERVATION_CREATED",
    entityType: "Reservation",
    entityId: created.reservationId,
    details: `Booking ${created.facility.facilityName} pada ${bookingDate} ${created.startTime}-${created.endTime}`,
  });

  return created;
}

/**
 * UC-5: Cancel Reservation (BR #6 & BR #7)
 */
export async function cancelReservationByUser(params: {
  reservationId: string;
  userId: string;
}) {
  const existing = await prisma.reservation.findUnique({
    where: { reservationId: params.reservationId },
    include: {
      facility: true,
      openMatch: { include: { participants: true } },
    },
  });

  if (!existing) {
    throw new DomainError("Reservasi tidak ditemukan.", 404, "NOT_FOUND");
  }
  if (existing.userId !== params.userId) {
    throw new DomainError("Anda tidak berhak membatalkan reservasi ini.", 403, "FORBIDDEN");
  }
  if (existing.status !== "Confirmed") {
    throw new DomainError(
      `Reservasi berstatus ${existing.status} tidak dapat dibatalkan.`,
      400,
      "INVALID_STATUS"
    );
  }

  // BR #6: Pembatalan mandiri hanya sebelum waktu bermain dimulai
  const startMs = parseWibDateTimeMs(existing.bookingDate, existing.startTime);
  if (Date.now() >= startMs) {
    throw new DomainError(
      "Pembatalan hanya dapat dilakukan sebelum waktu bermain dimulai",
      400,
      "BR6_AFTER_START_TIME"
    );
  }

  const updated = await withSqliteRetry(() =>
    prisma.$transaction(async (tx) => {
      const changed = await tx.reservation.updateMany({
        where: { reservationId: existing.reservationId, status: "Confirmed" },
        data: {
          status: "Cancelled",
          activeSlotKey: null,
          activeUserSlotKey: null,
        },
      });
      if (changed.count === 0) {
        throw new DomainError(
          "Reservasi sudah berubah status dan tidak dapat dibatalkan.",
          409,
          "INVALID_STATUS"
        );
      }

      if (existing.openMatch && existing.openMatch.status !== "Closed") {
        await tx.openMatch.update({
          where: { matchId: existing.openMatch.matchId },
          data: { status: "Closed" },
        });
      }

      await syncActiveBookingCount(tx, existing.userId);
      return tx.reservation.findUniqueOrThrow({
        where: { reservationId: existing.reservationId },
        include: { facility: true },
      });
    })
  );

  const notifications = [
    {
      userId: existing.userId,
      channel: "System" as const,
      title: `Reservasi ${existing.reservationId} Dibatalkan`,
      message: `Reservasi ${existing.facility.facilityName} (${existing.bookingDate} ${existing.startTime}-${existing.endTime}) berhasil dibatalkan. Slot kembali tersedia.`,
    },
  ];

  if (existing.openMatch) {
    for (const p of existing.openMatch.participants) {
      notifications.push({
        userId: p.userId,
        channel: "System" as const,
        title: `Open Match "${existing.openMatch.title}" Ditutup`,
        message: `Host membatalkan reservasi untuk sesi ${existing.facility.facilityName} (${existing.bookingDate} ${existing.startTime}-${existing.endTime}). Lobi Open Match otomatis ditutup.`,
      });
    }
  }

  await notificationSender.sendBulk(notifications);
  await recordAuditLog({
    userId: existing.userId,
    action: "RESERVATION_CANCELLED",
    entityType: "Reservation",
    entityId: existing.reservationId,
    details: `Pembatalan mandiri sebelum jam main (${existing.bookingDate} ${existing.startTime})`,
  });

  return updated;
}

/**
 * UC-4: Check-In di Kiosk GOR via Binusian Card atau Digital QR Code
 */
export async function checkInAtKiosk(params: {
  binusianCardId?: string;
  qrToken?: string;
  kioskTerminalId?: string;
}) {
  const terminal = params.kioskTerminalId?.trim() || "KIOSK-GOR-01";
  const todayWib = formatWibDate();

  let method: "BinusianCard" | "QR" = "BinusianCard";
  let reservation = null;
  let identifiedUser = null;

  if (params.qrToken && params.qrToken.trim()) {
    method = "QR";
    const token = params.qrToken.trim();
    reservation = await prisma.reservation.findUnique({
      where: { qrToken: token },
      include: {
        facility: true,
        registeredUser: { include: { user: true } },
        checkInRecord: true,
      },
    });
    if (!reservation) {
      throw new DomainError(
        "Digital QR Code tidak ditemukan atau tidak valid.",
        404,
        "QR_NOT_FOUND"
      );
    }
    identifiedUser = reservation.registeredUser.user;
    if (!identifiedUser.isActive) {
      throw new DomainError(
        "Hanya civitas aktif BINUS @Malang yang diizinkan",
        403,
        "BR4_FORBIDDEN"
      );
    }
  } else if (params.binusianCardId && params.binusianCardId.trim()) {
    method = "BinusianCard";
    const cardId = params.binusianCardId.trim();
    const user = await prisma.user.findUnique({
      where: { binusianCardId: cardId },
      include: { registeredUser: true },
    });
    if (!user || !user.isActive) {
      throw new DomainError(
        "Hanya civitas aktif BINUS @Malang yang diizinkan",
        403,
        "BR4_FORBIDDEN"
      );
    }
    identifiedUser = user;

    // Cari reservasi Confirmed hari ini milik user yang paling relevan dengan waktu sekarang
    const candidates = await prisma.reservation.findMany({
      where: {
        userId: user.userId,
        bookingDate: todayWib,
        status: "Confirmed",
      },
      include: {
        facility: true,
        registeredUser: { include: { user: true } },
        checkInRecord: true,
      },
      orderBy: { startTime: "asc" },
    });

    if (candidates.length === 0) {
      const checkedInToday = await prisma.reservation.findFirst({
        where: {
          userId: user.userId,
          bookingDate: todayWib,
          status: "CheckedIn",
        },
        include: {
          facility: true,
          checkInRecord: true,
          registeredUser: { include: { user: true } },
        },
        orderBy: { startTime: "desc" },
      });
      if (checkedInToday) {
        return {
          status: "ALREADY_CHECKED_IN" as const,
          reservation: checkedInToday,
          message: `Anda sudah melakukan Check-In sebelumnya di ${checkedInToday.facility.facilityName} (${checkedInToday.startTime}-${checkedInToday.endTime} WIB).`,
        };
      }
      const hallCfg = await getHallOperatingConfigForDate(todayWib);
      const currentSlot = getCurrentOperatingSlot(
        hallCfg.openTime,
        hallCfg.closeTime,
        hallCfg.slotDurationMin
      );
      return {
        status: "NO_ACTIVE_RESERVATION" as const,
        user: {
          userId: user.userId,
          fullName: user.fullName,
          role: user.role,
          binusianCardId: user.binusianCardId,
        },
        currentSlot,
        message: "Tidak ditemukan reservasi aktif atas kartu Anda pada jam ini.",
      };
    }

    // Prioritaskan reservasi yang jendela check-in-nya sedang terbuka
    reservation = candidates[0];
    for (const c of candidates) {
      const sched = await prisma.operatingSchedule.findUnique({
        where: {
          facilityId_dayOfWeek: {
            facilityId: c.facilityId,
            dayOfWeek: getWibDayOfWeek(c.bookingDate),
          },
        },
      });
      const win = isWithinCheckInWindow(
        c.bookingDate,
        c.startTime,
        sched?.checkInToleranceMin ?? 15
      );
      if (win.allowed) {
        reservation = c;
        break;
      }
    }
  } else {
    throw new DomainError("Masukkan ID Binusian Card atau pindai QR Code.", 400, "MISSING_INPUT");
  }

  if (reservation.status === "CheckedIn") {
    return {
      status: "ALREADY_CHECKED_IN" as const,
      reservation,
      message: `Anda sudah melakukan Check-In sebelumnya di ${reservation.facility.facilityName}.`,
    };
  }

  if (reservation.status !== "Confirmed") {
    throw new DomainError(
      `Reservasi berstatus ${reservation.status} tidak dapat digunakan untuk Check-In.`,
      400,
      "INVALID_STATUS"
    );
  }

  const schedule = await prisma.operatingSchedule.findUnique({
    where: {
      facilityId_dayOfWeek: {
        facilityId: reservation.facilityId,
        dayOfWeek: getWibDayOfWeek(reservation.bookingDate),
      },
    },
  });
  const toleranceMin = schedule?.checkInToleranceMin ?? 15;
  const windowCheck = isWithinCheckInWindow(
    reservation.bookingDate,
    reservation.startTime,
    toleranceMin
  );

  if (!windowCheck.allowed) {
    throw new DomainError(windowCheck.reason || "Di luar jendela check-in.", 400, "OUTSIDE_WINDOW");
  }

  const checkInId = `CHK-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  const updated = await withSqliteRetry(() =>
    prisma.$transaction(async (tx) => {
      const transitioned = await tx.reservation.updateMany({
        where: { reservationId: reservation!.reservationId, status: "Confirmed" },
        data: { status: "CheckedIn" },
      });
      if (transitioned.count === 0) {
        throw new DomainError(
          "Reservasi sudah berubah status (sudah Check-In atau dibatalkan).",
          409,
          "INVALID_STATUS"
        );
      }
      await tx.checkInRecord.create({
        data: {
          checkInId,
          reservationId: reservation!.reservationId,
          method,
          kioskTerminalId: terminal,
          isValid: true,
        },
      });
      return tx.reservation.findUniqueOrThrow({
        where: { reservationId: reservation!.reservationId },
        include: {
          facility: true,
          checkInRecord: true,
          registeredUser: { include: { user: true } },
        },
      });
    })
  );

  await recordAuditLog({
    userId: identifiedUser.userId,
    action: "CHECK_IN",
    entityType: "Reservation",
    entityId: updated.reservationId,
    details: `Check-In Berhasil via ${method} di ${terminal} (${updated.facility.facilityName})`,
  });

  await notificationSender.send({
    userId: identifiedUser.userId,
    channel: "System",
    title: "Check-In Berhasil",
    message: `Selamat bermain di ${updated.facility.facilityName} (${updated.bookingDate} ${updated.startTime}-${updated.endTime} WIB).`,
  });

  return {
    status: "CHECKED_IN" as const,
    reservation: updated,
    message: `Check-In Berhasil - ${updated.facility.facilityName}`,
  };
}

/**
 * UC-4 AF 3a + Keputusan #7a: Quick Walk-In Booking di Kiosk
 * Langsung berstatus CheckedIn + CheckInRecord, tetap melewati validasi BR #3 dan BR #5.
 */
export async function createWalkInReservation(params: {
  binusianCardId: string;
  facilityId: string;
  kioskTerminalId?: string;
}) {
  const terminal = params.kioskTerminalId?.trim() || "KIOSK-GOR-01";
  const user = await prisma.user.findUnique({
    where: { binusianCardId: params.binusianCardId.trim() },
    include: { registeredUser: true },
  });

  if (!user || !user.isActive || !user.registeredUser) {
    throw new DomainError(
      "Hanya civitas aktif BINUS @Malang yang diizinkan",
      403,
      "BR4_FORBIDDEN"
    );
  }

  const facility = await prisma.sportsFacility.findUnique({
    where: { facilityId: params.facilityId },
  });
  if (!facility || facility.status === "Maintenance") {
    throw new DomainError("Lapangan tidak tersedia untuk Walk-In saat ini.", 409, "UNAVAILABLE");
  }

  const todayWib = formatWibDate();
  const dayOfWeek = getWibDayOfWeek(todayWib);
  const schedule = await prisma.operatingSchedule.findUnique({
    where: { facilityId_dayOfWeek: { facilityId: params.facilityId, dayOfWeek } },
  });

  const openTime = schedule?.openTime ?? "06:00";
  const closeTime = schedule?.closeTime ?? "19:00";
  const slotDurationMin = schedule?.slotDurationMin ?? 60;
  const currentSlot = getCurrentOperatingSlot(openTime, closeTime, slotDurationMin);
  if (!currentSlot) {
    throw new DomainError(
      `Saat ini di luar jam operasional Sports Hall (${openTime}-${closeTime} WIB).`,
      400,
      "OUTSIDE_HOURS"
    );
  }

  const activeSlotKey = `${todayWib}|${currentSlot.startTime}`;
  const activeUserSlotKey = `${user.userId}|${todayWib}|${currentSlot.startTime}`;

  let created;
  try {
    created = await withSqliteRetry(() =>
      prisma.$transaction(async (tx) => {
        const dayBlocks = await tx.scheduleBlock.findMany({
          where: { blockDate: todayWib },
        });
        const block = dayBlocks.find((b) =>
          intervalsOverlap(currentSlot.startTime, currentSlot.endTime, b.startTime, b.endTime)
        );
        if (block) {
          throw new DomainError(
            `Seluruh hall sedang diblokir untuk kegiatan: ${block.reason}`,
            409,
            "SLOT_BLOCKED"
          );
        }

        const userConflict = await tx.reservation.findUnique({
          where: { activeUserSlotKey },
          include: { facility: true },
        });
        if (userConflict) {
          throw new DomainError(
            `Anda sudah memiliki reservasi aktif di jam yang sama pada ${userConflict.facility.facilityName}.`,
            409,
            "BR5_USER_CONFLICT"
          );
        }

        const hallConflict = await tx.reservation.findUnique({
          where: { activeSlotKey },
          include: { facility: true },
        });
        if (hallConflict) {
          if (hallConflict.facilityId !== params.facilityId) {
            throw new DomainError(
              HALL_MULTIFUNCTION_CONFLICT_MSG,
              409,
              "BR3_HALL_CONFLICT",
              { occupiedByFacilityName: hallConflict.facility.facilityName }
            );
          }
          throw new DomainError(
            "Lapangan tersebut sudah dipesan pada jam berjalan.",
            409,
            "BR3_COURT_CONFLICT"
          );
        }

        const reservationId = generateBookingId(todayWib);
        const qrToken = generateQrToken();
        const checkInId = `CHK-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

        const res = await tx.reservation.create({
          data: {
            reservationId,
            userId: user.userId,
            facilityId: params.facilityId,
            bookingDate: todayWib,
            startTime: currentSlot.startTime,
            endTime: currentSlot.endTime,
            status: "CheckedIn",
            qrToken,
            activeSlotKey,
            activeUserSlotKey,
            checkInRecord: {
              create: {
                checkInId,
                method: "BinusianCard",
                kioskTerminalId: terminal,
                isValid: true,
              },
            },
          },
          include: { facility: true, checkInRecord: true },
        });

        await syncActiveBookingCount(tx, user.userId);
        return res;
      })
    );
  } catch (err) {
    if (err instanceof DomainError) throw err;
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const targets = String((err.meta as { target?: unknown })?.target ?? "");
      if (targets.includes("activeUserSlotKey")) {
        throw new DomainError(
          "Anda sudah memiliki reservasi aktif di jam yang sama pada lapangan lain (BR #5).",
          409,
          "BR5_USER_CONFLICT"
        );
      }
      const winner = await prisma.reservation.findUnique({
        where: { activeSlotKey },
        include: { facility: true },
      });
      if (winner && winner.facilityId !== params.facilityId) {
        throw new DomainError(
          HALL_MULTIFUNCTION_CONFLICT_MSG,
          409,
          "BR3_HALL_CONFLICT",
          { occupiedByFacilityName: winner.facility.facilityName }
        );
      }
      throw new DomainError(
        "Lapangan tersebut baru saja dipesan oleh pengguna lain pada jam berjalan (BR #3).",
        409,
        "BR3_COURT_CONFLICT"
      );
    }
    throw err;
  }

  await recordAuditLog({
    userId: user.userId,
    action: "WALK_IN_CHECK_IN",
    entityType: "Reservation",
    entityId: created.reservationId,
    details: `Quick Walk-In Booking & Check-In ${created.facility.facilityName} (${todayWib} ${currentSlot.startTime}-${currentSlot.endTime})`,
  });

  await notificationSender.send({
    userId: user.userId,
    channel: "System",
    title: "Quick Walk-In & Check-In Berhasil",
    message: `Booking ${created.reservationId} untuk ${created.facility.facilityName} (${currentSlot.startTime}-${currentSlot.endTime} WIB) langsung berstatus CheckedIn.`,
  });

  return created;
}
