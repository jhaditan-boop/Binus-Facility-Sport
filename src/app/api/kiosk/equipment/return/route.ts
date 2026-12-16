import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, withSqliteRetry } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

const returnSchema = z.object({
  binusianCardId: z.string().optional(),
  qrToken: z.string().optional(),
  loanId: z.string().min(1, "Pilih transaksi pinjaman yang akan dikembalikan."),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = returnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input pengembalian alat tidak valid." },
        { status: 400 }
      );
    }

    const { binusianCardId, qrToken, loanId } = parsed.data;
    let user = null;

    if (qrToken && qrToken.trim()) {
      const resByQr = await prisma.reservation.findUnique({
        where: { qrToken: qrToken.trim() },
        include: { registeredUser: { include: { user: true } } },
      });
      user = resByQr?.registeredUser.user ?? null;
    } else if (binusianCardId && binusianCardId.trim()) {
      user = await prisma.user.findUnique({
        where: { binusianCardId: binusianCardId.trim() },
      });
    }

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Hanya civitas aktif BINUS @Malang yang diizinkan" },
        { status: 403 }
      );
    }

    const loan = await prisma.equipmentLoan.findUnique({
      where: { loanId },
      include: {
        reservation: true,
        equipmentItem: true,
      },
    });

    if (!loan) {
      return NextResponse.json({ error: "Data peminjaman alat tidak ditemukan." }, { status: 404 });
    }
    if (loan.reservation.userId !== user.userId) {
      return NextResponse.json(
        { error: "Pinjaman ini bukan milik pemegang kartu tersebut." },
        { status: 403 }
      );
    }
    if (loan.status === "Returned") {
      return NextResponse.json(
        { error: "Alat ini sudah tercatat dikembalikan sebelumnya." },
        { status: 400 }
      );
    }

    const updated = await withSqliteRetry(() =>
      prisma.$transaction(async (tx) => {
        const transitioned = await tx.equipmentLoan.updateMany({
          where: { loanId: loan.loanId, status: "Borrowed" },
          data: {
            status: "Returned",
            returnedAt: new Date(),
          },
        });
        if (transitioned.count === 0) {
          return null;
        }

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

        return tx.equipmentLoan.findUniqueOrThrow({ where: { loanId: loan.loanId } });
      })
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Alat ini sudah tercatat dikembalikan sebelumnya." },
        { status: 400 }
      );
    }

    await recordAuditLog({
      userId: user.userId,
      action: "EQUIPMENT_RETURNED",
      entityType: "EquipmentLoan",
      entityId: updated.loanId,
      details: `Pengembalian ${updated.quantity}x ${updated.itemName} via kiosk`,
    });

    await notificationSender.send({
      userId: user.userId,
      channel: "System",
      title: `Alat Dikembalikan (${updated.loanId})`,
      message: `${updated.quantity}x ${updated.itemName} telah dicatat Returned dan stok telah dipulihkan.`,
    });

    return NextResponse.json({ loan: updated });
  } catch (err) {
    console.error("[API /kiosk/equipment/return]", err);
    return NextResponse.json({ error: "Gagal memproses pengembalian alat." }, { status: 500 });
  }
}
