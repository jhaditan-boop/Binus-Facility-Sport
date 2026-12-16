import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender, type NotificationPayload } from "@/lib/adapters/notification";
import { syncActiveBookingCount } from "@/lib/services/reservation";
import { formatWibDate } from "@/lib/time";

const updateDamageSchema = z.object({
  status: z.enum(["Open", "InProgress", "Fixed"]),
  setFacilityMaintenance: z.boolean().optional(),
  confirmCancelAffected: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateDamageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Status tiket kerusakan tidak valid." },
        { status: 400 }
      );
    }

    const report = await prisma.damageReport.findUnique({
      where: { reportId: id },
      include: { facility: true },
    });
    if (!report) {
      return NextResponse.json({ error: "Tiket kerusakan tidak ditemukan." }, { status: 404 });
    }

    const todayWib = formatWibDate();
    let affectedBookings: Array<{
      reservationId: string;
      bookingDate: string;
      startTime: string;
      endTime: string;
      userId: string;
      userName: string;
      openMatchTitle: string | null;
      participantIds: string[];
    }> = [];

    if (parsed.data.setFacilityMaintenance && report.facility.status !== "Maintenance") {
      const affected = await prisma.reservation.findMany({
        where: {
          facilityId: report.facilityId,
          status: "Confirmed",
          bookingDate: { gte: todayWib },
        },
        include: {
          registeredUser: { include: { user: true } },
          openMatch: { include: { participants: true } },
        },
      });
      affectedBookings = affected.map((r) => ({
        reservationId: r.reservationId,
        bookingDate: r.bookingDate,
        startTime: r.startTime,
        endTime: r.endTime,
        userId: r.userId,
        userName: r.registeredUser.user.fullName,
        openMatchTitle: r.openMatch?.title ?? null,
        participantIds: r.openMatch?.participants.map((p) => p.userId) ?? [],
      }));

      if (affectedBookings.length > 0 && !parsed.data.confirmCancelAffected) {
        return NextResponse.json(
          {
            requiresConfirmation: true,
            message: `Terdapat ${affectedBookings.length} reservasi Confirmed yang terdampak perubahan status Maintenance pada ${report.facility.facilityName}.`,
            affectedReservations: affectedBookings,
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const dmg = await tx.damageReport.update({
        where: { reportId: id },
        data: {
          status: parsed.data.status,
          adminId: auth.user.userId,
        },
        include: { facility: true },
      });

      if (parsed.data.setFacilityMaintenance) {
        await tx.sportsFacility.update({
          where: { facilityId: report.facilityId },
          data: { status: "Maintenance" },
        });
        for (const ab of affectedBookings) {
          await tx.reservation.update({
            where: { reservationId: ab.reservationId },
            data: {
              status: "Cancelled",
              activeSlotKey: null,
              activeUserSlotKey: null,
              cancelReason: `Maintenance darurat akibat laporan kerusakan ${report.reportId}`,
            },
          });
          await tx.openMatch.updateMany({
            where: { reservationId: ab.reservationId, status: { not: "Closed" } },
            data: { status: "Closed" },
          });
          await syncActiveBookingCount(tx, ab.userId);
        }
      }

      return dmg;
    });

    const notifs: NotificationPayload[] = [
      {
        userId: report.userId,
        channel: "System",
        title: `Update Tiket Kerusakan ${report.reportId}`,
        message: `Status laporan kerusakan pada ${report.facility.facilityName} diperbarui menjadi ${parsed.data.status}.`,
      },
    ];
    for (const ab of affectedBookings) {
      notifs.push({
        userId: ab.userId,
        channel: "Email",
        title: `Pembatalan Maintenance: ${ab.reservationId}`,
        message: `Reservasi Anda di ${report.facility.facilityName} (${ab.bookingDate} ${ab.startTime}-${ab.endTime}) dibatalkan karena perbaikan kerusakan kritis.`,
      });
      for (const pid of ab.participantIds) {
        notifs.push({
          userId: pid,
          channel: "System",
          title: `Open Match "${ab.openMatchTitle}" Ditutup`,
          message: `Lapangan ${report.facility.facilityName} berstatus Maintenance akibat perbaikan kerusakan kritis sehingga sesi ${ab.bookingDate} ${ab.startTime} WIB dibatalkan.`,
        });
      }
    }
    await notificationSender.sendBulk(notifs);

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_DAMAGE_UPDATED",
      entityType: "DamageReport",
      entityId: report.reportId,
      details: `Ubah status kerusakan -> ${parsed.data.status}${parsed.data.setFacilityMaintenance ? " + set lapangan Maintenance" : ""}`,
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    console.error("[API PATCH /admin/damage-reports/[id]]", err);
    return NextResponse.json({ error: "Gagal memperbarui tiket kerusakan." }, { status: 500 });
  }
}
