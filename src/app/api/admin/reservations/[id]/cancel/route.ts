import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender, type NotificationPayload } from "@/lib/adapters/notification";
import { syncActiveBookingCount } from "@/lib/services/reservation";

const adminCancelSchema = z.object({
  reason: z.string().trim().min(3, "Alasan pembatalan darurat wajib diisi."),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = adminCancelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Alasan pembatalan wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.reservation.findUnique({
      where: { reservationId: id },
      include: {
        facility: true,
        openMatch: { include: { participants: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Reservasi tidak ditemukan." }, { status: 404 });
    }
    // UC-8 AF 3a: Completed dikunci agar catatan historis laporan utuh
    if (existing.status === "Completed") {
      return NextResponse.json(
        { error: "Reservasi berstatus Completed dikunci dan tidak dapat diubah." },
        { status: 409 }
      );
    }
    if (existing.status === "Cancelled" || existing.status === "AutoCancelled") {
      return NextResponse.json(
        { error: `Reservasi sudah berstatus ${existing.status}.` },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.reservation.update({
        where: { reservationId: id },
        data: {
          status: "Cancelled",
          activeSlotKey: null,
          activeUserSlotKey: null,
          cancelReason: parsed.data.reason,
        },
        include: { facility: true },
      });

      if (existing.openMatch && existing.openMatch.status !== "Closed") {
        await tx.openMatch.update({
          where: { matchId: existing.openMatch.matchId },
          data: { status: "Closed" },
        });
      }

      await syncActiveBookingCount(tx, existing.userId);
      return res;
    });

    const notifs: NotificationPayload[] = [
      {
        userId: existing.userId,
        channel: "Email",
        title: `Pembatalan oleh Admin (${existing.reservationId})`,
        message: `Reservasi ${existing.facility.facilityName} (${existing.bookingDate} ${existing.startTime}-${existing.endTime} WIB) dibatalkan oleh Administrator. Alasan: ${parsed.data.reason}.`,
      },
    ];
    if (existing.openMatch) {
      for (const p of existing.openMatch.participants) {
        notifs.push({
          userId: p.userId,
          channel: "System",
          title: `Open Match "${existing.openMatch.title}" Ditutup`,
          message: `Jadwal terkait dibatalkan oleh Administrator (${parsed.data.reason}).`,
        });
      }
    }
    await notificationSender.sendBulk(notifs);

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_RESERVATION_CANCELLED",
      entityType: "Reservation",
      entityId: existing.reservationId,
      details: `Pembatalan darurat Admin: ${parsed.data.reason}`,
    });

    return NextResponse.json({ reservation: updated });
  } catch (err) {
    console.error("[API POST /admin/reservations/[id]/cancel]", err);
    return NextResponse.json({ error: "Gagal membatalkan reservasi." }, { status: 500 });
  }
}
