import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.reservation.findUnique({
    where: { reservationId: id },
    include: { facility: true, checkInRecord: true },
  });

  if (!existing) {
    return NextResponse.json({ error: "Reservasi tidak ditemukan." }, { status: 404 });
  }
  if (existing.status === "Completed") {
    return NextResponse.json(
      { error: "Reservasi berstatus Completed dikunci dan tidak dapat diubah." },
      { status: 409 }
    );
  }
  if (existing.status !== "Confirmed") {
    return NextResponse.json(
      { error: `Hanya reservasi berstatus Confirmed yang bisa di-check-in manual.` },
      { status: 400 }
    );
  }

  const checkInId = `CHK-ADM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const updated = await prisma.$transaction(async (tx) => {
    if (!existing.checkInRecord) {
      await tx.checkInRecord.create({
        data: {
          checkInId,
          reservationId: existing.reservationId,
          method: "BinusianCard",
          kioskTerminalId: "ADMIN-MANUAL",
          isValid: true,
        },
      });
    }
    return tx.reservation.update({
      where: { reservationId: existing.reservationId },
      data: { status: "CheckedIn" },
      include: { facility: true, checkInRecord: true },
    });
  });

  await notificationSender.send({
    userId: existing.userId,
    channel: "System",
    title: `Check-In Manual (${existing.reservationId})`,
    message: `Administrator melakukan check-in manual untuk ${existing.facility.facilityName} (${existing.bookingDate} ${existing.startTime}-${existing.endTime} WIB).`,
  });

  await recordAuditLog({
    userId: auth.user.userId,
    action: "ADMIN_MANUAL_CHECK_IN",
    entityType: "Reservation",
    entityId: existing.reservationId,
    details: `Check-In manual oleh Administrator (${existing.facility.facilityName})`,
  });

  return NextResponse.json({ reservation: updated });
}
