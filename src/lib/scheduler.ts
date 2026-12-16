import { prisma, ensureSqliteWal } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender, type NotificationPayload } from "@/lib/adapters/notification";
import { syncActiveBookingCount } from "@/lib/services/reservation";
import { getWibDayOfWeek, parseWibDateTimeMs } from "@/lib/time";

export interface SchedulerCycleSummary {
  autoCancelledIds: string[];
  completedIds: string[];
  remindersSentIds: string[];
  ranAt: string;
}

const globalForScheduler = globalThis as unknown as {
  schedulerStarted?: boolean;
  schedulerTimer?: ReturnType<typeof setInterval>;
};

/**
 * Siklus scheduler server:
 * 1. Auto-Cancel No-Show (UC-4 S-1, BR #7): Confirmed melewati startTime + checkInToleranceMin tanpa CheckInRecord.
 * 2. Auto-Complete (Fig. 9-4, Keputusan #7c): CheckedIn melewati endTime -> Completed (EquipmentLoan tetap Borrowed jika belum dikembalikan).
 * 3. Pengingat jadwal (FR 3.4): Confirmed <= 60 menit sebelum startTime yang belum mendapat pengingat akhir.
 */
export async function runReservationSchedulerOnce(
  now: Date = new Date()
): Promise<SchedulerCycleSummary> {
  await ensureSqliteWal();
  const nowMs = now.getTime();
  const autoCancelledIds: string[] = [];
  const completedIds: string[] = [];
  const remindersSentIds: string[] = [];

  // 1. Proses Confirmed reservations (Auto-Cancel No-Show + Reminder)
  const confirmedList = await prisma.reservation.findMany({
    where: { status: "Confirmed" },
    include: {
      facility: true,
      checkInRecord: true,
      openMatch: { include: { participants: true } },
    },
  });

  for (const res of confirmedList) {
    if (res.checkInRecord) continue;

    const dayOfWeek = getWibDayOfWeek(res.bookingDate);
    const schedule = await prisma.operatingSchedule.findUnique({
      where: { facilityId_dayOfWeek: { facilityId: res.facilityId, dayOfWeek } },
    });
    const toleranceMin = schedule?.checkInToleranceMin ?? 15;

    const startMs = parseWibDateTimeMs(res.bookingDate, res.startTime);
    const deadlineMs = startMs + toleranceMin * 60 * 1000;

    if (nowMs > deadlineMs) {
      const didAutoCancel = await prisma.$transaction(async (tx) => {
        const updated = await tx.reservation.updateMany({
          where: { reservationId: res.reservationId, status: "Confirmed" },
          data: {
            status: "AutoCancelled",
            activeSlotKey: null,
            activeUserSlotKey: null,
          },
        });
        if (updated.count === 0) return false;

        if (res.openMatch && res.openMatch.status !== "Closed") {
          await tx.openMatch.update({
            where: { matchId: res.openMatch.matchId },
            data: { status: "Closed" },
          });
        }
        await syncActiveBookingCount(tx, res.userId);
        return true;
      });
      if (!didAutoCancel) continue;

      const notifs: NotificationPayload[] = [
        {
          userId: res.userId,
          channel: "WhatsApp",
          title: `Auto-Cancel No-Show (${res.reservationId})`,
          message: `Reservasi ${res.facility.facilityName} (${res.bookingDate} ${res.startTime}-${res.endTime} WIB) dibatalkan otomatis karena melewati batas check-in ${toleranceMin} menit. Slot kembali Available.`,
        },
      ];
      if (res.openMatch) {
        for (const p of res.openMatch.participants) {
          notifs.push({
            userId: p.userId,
            channel: "System",
            title: `Open Match "${res.openMatch.title}" Ditutup`,
            message: `Reservasi host dibatalkan otomatis karena tidak check-in. Lobi Open Match ditutup.`,
          });
        }
      }
      await notificationSender.sendBulk(notifs);
      await recordAuditLog({
        userId: res.userId,
        action: "RESERVATION_AUTO_CANCELLED",
        entityType: "Reservation",
        entityId: res.reservationId,
        details: `Auto-Cancel No-Show melewati toleransi ${toleranceMin} menit (${res.bookingDate} ${res.startTime})`,
      });
      autoCancelledIds.push(res.reservationId);
    } else if (!res.reminderSent && nowMs >= startMs - 60 * 60 * 1000 && nowMs < startMs) {
      await prisma.reservation.update({
        where: { reservationId: res.reservationId },
        data: { reminderSent: true },
      });
      await notificationSender.send({
        userId: res.userId,
        channel: "Email",
        title: `Pengingat Sesi Bermain ${res.facility.facilityName}`,
        message: `Jadwal Anda dimulai pukul ${res.startTime} WIB (${res.bookingDate}). Check-in dibuka 15 menit sebelum mulai melalui Binusian Card atau QR Code ${res.qrToken}.`,
      });
      remindersSentIds.push(res.reservationId);
    }
  }

  // 2. Proses CheckedIn -> Completed setelah endTime lewat (Fig. 9-4)
  const checkedInList = await prisma.reservation.findMany({
    where: { status: "CheckedIn" },
    include: { facility: true },
  });

  for (const res of checkedInList) {
    const endMs = parseWibDateTimeMs(res.bookingDate, res.endTime);
    if (nowMs >= endMs) {
      const didComplete = await prisma.$transaction(async (tx) => {
        const updated = await tx.reservation.updateMany({
          where: { reservationId: res.reservationId, status: "CheckedIn" },
          data: {
            status: "Completed",
            activeSlotKey: null,
            activeUserSlotKey: null,
          },
        });
        if (updated.count === 0) return false;
        await syncActiveBookingCount(tx, res.userId);
        return true;
      });
      if (!didComplete) continue;
      await recordAuditLog({
        userId: res.userId,
        action: "RESERVATION_COMPLETED",
        entityType: "Reservation",
        entityId: res.reservationId,
        details: `Sesi selesai pada ${res.bookingDate} ${res.endTime} WIB`,
      });
      completedIds.push(res.reservationId);
    }
  }

  return {
    autoCancelledIds,
    completedIds,
    remindersSentIds,
    ranAt: now.toISOString(),
  };
}

export function startReservationScheduler(): void {
  if (globalForScheduler.schedulerStarted) return;
  globalForScheduler.schedulerStarted = true;

  // Jalankan segera saat startup lalu setiap 60 detik di server Node.js
  runReservationSchedulerOnce().catch((err) => {
    console.error("[Scheduler] Error siklus awal:", err);
  });

  globalForScheduler.schedulerTimer = setInterval(() => {
    runReservationSchedulerOnce().catch((err) => {
      console.error("[Scheduler] Error siklus periodik:", err);
    });
  }, 60 * 1000);
}
