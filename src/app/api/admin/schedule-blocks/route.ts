import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender, type NotificationPayload } from "@/lib/adapters/notification";
import { syncActiveBookingCount } from "@/lib/services/reservation";
import { intervalsOverlap } from "@/lib/time";

const blockSchema = z.object({
  facilityId: z.string().min(1, "Lapangan wajib dipilih."),
  blockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal blokir YYYY-MM-DD."),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Format jam mulai HH:MM."),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Format jam selesai HH:MM."),
  reason: z.string().trim().min(3, "Alasan acara kampus/UKM wajib diisi."),
  confirmCancelAffected: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const blocks = await prisma.scheduleBlock.findMany({
    include: { facility: true },
    orderBy: [{ blockDate: "desc" }, { startTime: "asc" }],
  });
  return NextResponse.json({ blocks });
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = blockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data blokir slot tidak valid." },
        { status: 400 }
      );
    }

    const { facilityId, blockDate, startTime, endTime, reason, confirmCancelAffected } =
      parsed.data;

    if (startTime >= endTime) {
      return NextResponse.json(
        { error: "Jam mulai blokir harus lebih awal dari jam selesai." },
        { status: 400 }
      );
    }

    const facility = await prisma.sportsFacility.findUnique({ where: { facilityId } });
    if (!facility) {
      return NextResponse.json({ error: "Lapangan tidak ditemukan." }, { status: 404 });
    }

    // Blokir acara kampus menutup semua lapangan di slot tersebut (hall multifungsi)
    const dayReservations = await prisma.reservation.findMany({
      where: {
        bookingDate: blockDate,
        status: "Confirmed",
      },
      include: {
        facility: true,
        registeredUser: { include: { user: true } },
        openMatch: { include: { participants: true } },
      },
    });
    const affected = dayReservations.filter((r) =>
      intervalsOverlap(r.startTime, r.endTime, startTime, endTime)
    );

    const affectedList = affected.map((r) => ({
      reservationId: r.reservationId,
      facilityName: r.facility.facilityName,
      bookingDate: r.bookingDate,
      startTime: r.startTime,
      endTime: r.endTime,
      userId: r.userId,
      userName: r.registeredUser.user.fullName,
      openMatchTitle: r.openMatch?.title ?? null,
      participantIds: r.openMatch?.participants.map((p) => p.userId) ?? [],
    }));

    // UC-7 AF 4a: Minta konfirmasi bila ada reservasi Confirmed terdampak di seluruh hall
    if (affectedList.length > 0 && !confirmCancelAffected) {
      return NextResponse.json(
        {
          requiresConfirmation: true,
          message: `Blokir acara kampus menutup seluruh hall. Terdapat ${affectedList.length} reservasi Confirmed di rentang slot yang diblokir. Konfirmasi untuk membatalkan dan mengirim notifikasi ke pemesan.`,
          affectedReservations: affectedList,
        },
        { status: 409 }
      );
    }

    const blockId = `BLK-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const block = await prisma.$transaction(async (tx) => {
      const created = await tx.scheduleBlock.create({
        data: {
          blockId,
          facilityId,
          blockDate,
          startTime,
          endTime,
          reason,
          createdByAdminId: auth.user.userId,
        },
        include: { facility: true },
      });

      for (const ab of affectedList) {
        await tx.reservation.update({
          where: { reservationId: ab.reservationId },
          data: {
            status: "Cancelled",
            activeSlotKey: null,
            activeUserSlotKey: null,
            cancelReason: `Slot diblokir acara resmi: ${reason}`,
          },
        });
        await tx.openMatch.updateMany({
          where: { reservationId: ab.reservationId, status: { not: "Closed" } },
          data: { status: "Closed" },
        });
        await syncActiveBookingCount(tx, ab.userId);
      }

      return created;
    });

    if (affectedList.length > 0) {
      const notifs: NotificationPayload[] = [];
      for (const ab of affectedList) {
        notifs.push({
          userId: ab.userId,
          channel: "Email",
          title: `Pembatalan Acara Kampus: ${ab.reservationId}`,
          message: `Mohon maaf, reservasi Anda di ${ab.facilityName} (${ab.bookingDate} ${ab.startTime}-${ab.endTime} WIB) dibatalkan karena seluruh hall digunakan untuk kegiatan: ${reason}.`,
        });
        for (const pid of ab.participantIds) {
          notifs.push({
            userId: pid,
            channel: "System",
            title: `Open Match "${ab.openMatchTitle}" Ditutup`,
            message: `Slot ${ab.facilityName} (${ab.bookingDate} ${ab.startTime} WIB) digunakan untuk acara resmi: ${reason}.`,
          });
        }
      }
      await notificationSender.sendBulk(notifs);
    }

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_SLOT_BLOCKED",
      entityType: "ScheduleBlock",
      entityId: block.blockId,
      details: `Blokir seluruh hall (referensi: ${facility.facilityName}, ${blockDate} ${startTime}-${endTime}): ${reason} (terdampak: ${affectedList.length})`,
    });

    return NextResponse.json({ block, cancelledAffectedCount: affectedList.length }, { status: 201 });
  } catch (err) {
    console.error("[API POST /admin/schedule-blocks]", err);
    return NextResponse.json({ error: "Gagal memblokir slot acara." }, { status: 500 });
  }
}
