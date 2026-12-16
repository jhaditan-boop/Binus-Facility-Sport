import { prisma } from "@/lib/prisma";
import {
  diffDaysWib,
  formatWibDate,
  generateTimeSlots,
  getWibDayOfWeek,
  intervalsOverlap,
  parseWibDateTimeMs,
} from "@/lib/time";

export type SlotDisplayStatus = "Available" | "Booked" | "Maintenance";

export interface SlotAvailabilityItem {
  startTime: string;
  endTime: string;
  label: string;
  status: SlotDisplayStatus;
  reason?: string;
  occupiedByFacilityName?: string;
  isPast: boolean;
  ongoingWalkInOnly: boolean;
  reservedByCurrentUser: boolean;
}

export interface FacilityAvailabilityResult {
  facility: {
    facilityId: string;
    facilityName: string;
    sportType: string;
    locationArea: string;
    status: string;
  };
  date: string;
  dayOfWeek: string;
  maxAdvanceDays: number;
  checkInToleranceMin: number;
  openTime: string;
  closeTime: string;
  dateAllowed: boolean;
  dateError?: string;
  slots: SlotAvailabilityItem[];
}

export async function getFacilityAvailability(params: {
  facilityId: string;
  date: string;
  currentUserId?: string;
}): Promise<FacilityAvailabilityResult | null> {
  const facility = await prisma.sportsFacility.findUnique({
    where: { facilityId: params.facilityId },
  });
  if (!facility) return null;

  const dayOfWeek = getWibDayOfWeek(params.date);
  const schedule = await prisma.operatingSchedule.findUnique({
    where: {
      facilityId_dayOfWeek: {
        facilityId: params.facilityId,
        dayOfWeek,
      },
    },
  });

  const openTime = schedule?.openTime ?? "06:00";
  const closeTime = schedule?.closeTime ?? "19:00";
  const slotDurationMin = schedule?.slotDurationMin ?? 60;
  const maxAdvanceDays = schedule?.maxAdvanceDays ?? 3;
  const checkInToleranceMin = schedule?.checkInToleranceMin ?? 15;

  const todayWib = formatWibDate();
  const deltaDays = diffDaysWib(todayWib, params.date);
  let dateAllowed = true;
  let dateError: string | undefined;

  if (deltaDays < 0) {
    dateAllowed = false;
    dateError = "Tanggal yang dipilih sudah lewat.";
  } else if (deltaDays > maxAdvanceDays) {
    dateAllowed = false;
    dateError = `Pemesanan hanya dapat dilakukan maksimal H-${maxAdvanceDays} dari hari ini.`;
  }

  // Hall bersifat multifungsi: ambil reservasi aktif & blokir acara di seluruh lapangan pada tanggal ini
  const [reservations, blocks] = await Promise.all([
    prisma.reservation.findMany({
      where: {
        bookingDate: params.date,
        status: { in: ["PendingValidation", "Confirmed", "CheckedIn"] },
      },
      select: {
        facilityId: true,
        startTime: true,
        endTime: true,
        userId: true,
        status: true,
        facility: {
          select: {
            facilityName: true,
          },
        },
      },
    }),
    prisma.scheduleBlock.findMany({
      where: {
        blockDate: params.date,
      },
    }),
  ]);

  const nowMs = Date.now();
  const slotDefs = generateTimeSlots(openTime, closeTime, slotDurationMin);

  const slots: SlotAvailabilityItem[] = slotDefs.map((slot) => {
    const slotStartMs = parseWibDateTimeMs(params.date, slot.startTime);
    const slotEndMs = parseWibDateTimeMs(params.date, slot.endTime);
    const isPast = deltaDays < 0 || (deltaDays === 0 && nowMs >= slotEndMs);
    const isOngoing = deltaDays === 0 && nowMs > slotStartMs && nowMs < slotEndMs;

    const activeBooking = reservations.find((r) =>
      intervalsOverlap(slot.startTime, slot.endTime, r.startTime, r.endTime)
    );
    const activeBlock = blocks.find((b) =>
      intervalsOverlap(slot.startTime, slot.endTime, b.startTime, b.endTime)
    );

    let status: SlotDisplayStatus = "Available";
    let reason: string | undefined;
    let occupiedByFacilityName: string | undefined;
    let ongoingWalkInOnly = false;

    if (facility.status === "Maintenance") {
      // Maintenance satu lapangan hanya menutup lapangan ini saja
      status = "Maintenance";
      reason = "Lapangan dalam status Maintenance (Tidak Tersedia)";
    } else if (activeBlock) {
      // Blokir acara kampus menutup semua lapangan pada slot tersebut
      status = "Maintenance";
      reason = `Acara Kampus/UKM (seluruh hall): ${activeBlock.reason}`;
    } else if (activeBooking) {
      status = "Booked";
      if (activeBooking.facilityId !== params.facilityId) {
        occupiedByFacilityName = activeBooking.facility.facilityName;
        reason = `Dipakai untuk ${activeBooking.facility.facilityName}`;
      } else {
        reason =
          activeBooking.userId === params.currentUserId
            ? "Sudah Anda pesan"
            : "Sudah dipesan civitas lain";
      }
    } else if (isPast) {
      reason = "Waktu slot sudah terlewat";
    } else if (isOngoing) {
      ongoingWalkInOnly = true;
      reason = "Slot sedang berjalan — gunakan Quick Walk-In di Kiosk GOR";
    }

    return {
      startTime: slot.startTime,
      endTime: slot.endTime,
      label: slot.label,
      status,
      reason,
      occupiedByFacilityName,
      isPast,
      ongoingWalkInOnly,
      reservedByCurrentUser: activeBooking?.userId === params.currentUserId,
    };
  });

  return {
    facility,
    date: params.date,
    dayOfWeek,
    maxAdvanceDays,
    checkInToleranceMin,
    openTime,
    closeTime,
    dateAllowed,
    dateError,
    slots,
  };
}

/**
 * Mengambil jam operasional acuan hall pada tanggal tertentu dari OperatingSchedule.
 */
export async function getHallOperatingConfigForDate(dateStr: string): Promise<{
  openTime: string;
  closeTime: string;
  slotDurationMin: number;
}> {
  const dayOfWeek = getWibDayOfWeek(dateStr);
  const sched = await prisma.operatingSchedule.findFirst({
    where: { dayOfWeek },
    orderBy: { scheduleId: "asc" },
  });
  return {
    openTime: sched?.openTime ?? "06:00",
    closeTime: sched?.closeTime ?? "19:00",
    slotDurationMin: sched?.slotDurationMin ?? 60,
  };
}

/**
 * Menentukan daftar lapangan yang tersedia untuk Quick Walk-In Booking di kiosk
 * pada slot jam berjalan dengan menerapkan aturan hall multifungsi.
 */
export async function getWalkInAvailabilityForSlot(
  todayWib: string,
  startTime: string,
  endTime?: string
): Promise<{
  walkInFacilities: Array<{
    facilityId: string;
    facilityName: string;
    sportType: string;
    locationArea: string;
  }>;
  unavailableReason: string | null;
}> {
  const [allFacilities, dayBookings, dayBlocks] = await Promise.all([
    prisma.sportsFacility.findMany({
      where: { status: "Active" },
      orderBy: { facilityName: "asc" },
    }),
    prisma.reservation.findMany({
      where: {
        bookingDate: todayWib,
        status: { in: ["PendingValidation", "Confirmed", "CheckedIn"] },
      },
      include: { facility: true },
    }),
    prisma.scheduleBlock.findMany({
      where: {
        blockDate: todayWib,
      },
    }),
  ]);

  const effectiveEnd = endTime ?? `${String(Number(startTime.split(":")[0]) + 1).padStart(2, "0")}:${startTime.split(":")[1] ?? "00"}`;
  const activeHallBooking = dayBookings.find((r) =>
    intervalsOverlap(startTime, effectiveEnd, r.startTime, r.endTime)
  );
  const activeHallBlock = dayBlocks.find((b) =>
    intervalsOverlap(startTime, effectiveEnd, b.startTime, b.endTime)
  );

  if (activeHallBooking) {
    return {
      walkInFacilities: [],
      unavailableReason: `Slot ini sudah dipakai untuk ${activeHallBooking.facility.facilityName} karena hall bersifat multifungsi.`,
    };
  }

  if (activeHallBlock) {
    return {
      walkInFacilities: [],
      unavailableReason: `Seluruh hall sedang diblokir untuk acara kampus/UKM: ${activeHallBlock.reason}.`,
    };
  }

  return {
    walkInFacilities: allFacilities.map((f) => ({
      facilityId: f.facilityId,
      facilityName: f.facilityName,
      sportType: f.sportType,
      locationArea: f.locationArea,
    })),
    unavailableReason: null,
  };
}
