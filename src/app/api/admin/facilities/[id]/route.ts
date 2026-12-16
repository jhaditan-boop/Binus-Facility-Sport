import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";
import { syncActiveBookingCount } from "@/lib/services/reservation";
import { formatWibDate } from "@/lib/time";

const updateFacilitySchema = z.object({
  facilityName: z.string().trim().min(3).optional(),
  locationArea: z.string().trim().min(3).optional(),
  status: z.enum(["Active", "Maintenance"]).optional(),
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
    const parsed = updateFacilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pembaruan lapangan tidak valid." },
        { status: 400 }
      );
    }

    const existing = await prisma.sportsFacility.findUnique({
      where: { facilityId: id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Lapangan tidak ditemukan." }, { status: 404 });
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

    if (parsed.data.status === "Maintenance" && existing.status !== "Maintenance") {
      const affected = await prisma.reservation.findMany({
        where: {
          facilityId: id,
          status: "Confirmed",
          bookingDate: { gte: todayWib },
        },
        include: {
          registeredUser: { include: { user: true } },
          openMatch: { include: { participants: true } },
        },
        orderBy: [{ bookingDate: "asc" }, { startTime: "asc" }],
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

      // UC-7 AF 4a: Tampilkan daftar terdampak & minta konfirmasi admin
      if (affectedBookings.length > 0 && !parsed.data.confirmCancelAffected) {
        return NextResponse.json(
          {
            requiresConfirmation: true,
            message: `Terdapat ${affectedBookings.length} reservasi Confirmed yang terdampak status Maintenance. Konfirmasi untuk membatalkan dan mengirim notifikasi ke pemesan.`,
            affectedReservations: affectedBookings,
          },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const fac = await tx.sportsFacility.update({
        where: { facilityId: id },
        data: {
          ...(parsed.data.facilityName ? { facilityName: parsed.data.facilityName } : {}),
          ...(parsed.data.locationArea ? { locationArea: parsed.data.locationArea } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
        },
      });

      for (const ab of affectedBookings) {
        await tx.reservation.update({
          where: { reservationId: ab.reservationId },
          data: {
            status: "Cancelled",
            activeSlotKey: null,
            activeUserSlotKey: null,
            cancelReason: "Lapangan ditutup untuk Maintenance oleh Administrator",
          },
        });
        await tx.openMatch.updateMany({
          where: { reservationId: ab.reservationId, status: { not: "Closed" } },
          data: { status: "Closed" },
        });
        await syncActiveBookingCount(tx, ab.userId);
      }

      return fac;
    });

    if (affectedBookings.length > 0) {
      const notifs = [];
      for (const ab of affectedBookings) {
        notifs.push({
          userId: ab.userId,
          channel: "Email" as const,
          title: `Pembatalan Maintenance: ${ab.reservationId}`,
          message: `Mohon maaf, reservasi Anda di ${updated.facilityName} (${ab.bookingDate} ${ab.startTime}-${ab.endTime} WIB) dibatalkan karena lapangan memasuki status Maintenance.`,
        });
        for (const pid of ab.participantIds) {
          notifs.push({
            userId: pid,
            channel: "System" as const,
            title: `Open Match "${ab.openMatchTitle}" Ditutup`,
            message: `Lapangan ${updated.facilityName} berstatus Maintenance sehingga sesi pada ${ab.bookingDate} ${ab.startTime} WIB dibatalkan.`,
          });
        }
      }
      await notificationSender.sendBulk(notifs);
    }

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_FACILITY_UPDATED",
      entityType: "SportsFacility",
      entityId: updated.facilityId,
      details: `Ubah fasilitas ${updated.facilityName} (status: ${updated.status}, terdampak dibatalkan: ${affectedBookings.length})`,
    });

    return NextResponse.json({
      facility: updated,
      cancelledAffectedCount: affectedBookings.length,
    });
  } catch (err) {
    console.error("[API PATCH /admin/facilities/[id]]", err);
    return NextResponse.json({ error: "Gagal memperbarui fasilitas." }, { status: 500 });
  }
}
