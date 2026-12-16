import { NextResponse } from "next/server";
import { prisma, withSqliteRetry } from "@/lib/prisma";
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
  const loan = await prisma.equipmentLoan.findUnique({
    where: { loanId: id },
    include: { equipmentItem: true, reservation: true },
  });

  if (!loan) {
    return NextResponse.json({ error: "Data peminjaman alat tidak ditemukan." }, { status: 404 });
  }
  if (loan.status === "Returned") {
    return NextResponse.json({ error: "Alat sudah berstatus Returned." }, { status: 400 });
  }

  const updated = await withSqliteRetry(() =>
    prisma.$transaction(async (tx) => {
      const transitioned = await tx.equipmentLoan.updateMany({
        where: { loanId: id, status: "Borrowed" },
        data: { status: "Returned", returnedAt: new Date() },
      });
      if (transitioned.count === 0) return null;

      const latestItem = await tx.equipmentItem.findUnique({
        where: { itemId: loan.equipmentItemId },
      });
      if (latestItem) {
        const nextStock = Math.min(
          latestItem.totalStock,
          latestItem.availableStock + loan.quantity
        );
        await tx.equipmentItem.update({
          where: { itemId: loan.equipmentItemId },
          data: { availableStock: nextStock },
        });
      }
      return tx.equipmentLoan.findUniqueOrThrow({ where: { loanId: id } });
    })
  );

  if (!updated) {
    return NextResponse.json({ error: "Alat sudah berstatus Returned." }, { status: 400 });
  }

  await notificationSender.send({
    userId: loan.reservation.userId,
    channel: "System",
    title: `Pengembalian Alat Dikonfirmasi (${loan.loanId})`,
    message: `Administrator mengonfirmasi pengembalian ${loan.quantity}x ${loan.itemName}.`,
  });

  await recordAuditLog({
    userId: auth.user.userId,
    action: "ADMIN_EQUIPMENT_RETURN_CONFIRMED",
    entityType: "EquipmentLoan",
    entityId: loan.loanId,
    details: `Konfirmasi pengembalian ${loan.quantity}x ${loan.itemName}`,
  });

  return NextResponse.json({ loan: updated });
}
