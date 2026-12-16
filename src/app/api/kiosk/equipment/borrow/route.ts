import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, withSqliteRetry } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";
import { formatWibDate } from "@/lib/time";

const borrowSchema = z.object({
  binusianCardId: z.string().optional(),
  qrToken: z.string().optional(),
  equipmentItemId: z.string().min(1, "Pilih alat olahraga terlebih dahulu."),
  quantity: z.number().int().min(1).max(5).default(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = borrowSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input peminjaman alat tidak valid." },
        { status: 400 }
      );
    }

    const { binusianCardId, qrToken, equipmentItemId, quantity } = parsed.data;
    const todayWib = formatWibDate();

    let user = null;
    let activeRes = null;

    if (qrToken && qrToken.trim()) {
      const resByQr = await prisma.reservation.findUnique({
        where: { qrToken: qrToken.trim() },
        include: {
          facility: true,
          registeredUser: { include: { user: true } },
        },
      });
      if (!resByQr || !resByQr.registeredUser.user.isActive) {
        return NextResponse.json(
          { error: "Hanya civitas aktif BINUS @Malang yang diizinkan" },
          { status: 403 }
        );
      }
      user = resByQr.registeredUser.user;
      if (
        resByQr.bookingDate === todayWib &&
        (resByQr.status === "Confirmed" || resByQr.status === "CheckedIn")
      ) {
        activeRes = resByQr;
      }
    } else if (binusianCardId && binusianCardId.trim()) {
      user = await prisma.user.findUnique({
        where: { binusianCardId: binusianCardId.trim() },
      });
      if (!user || !user.isActive) {
        return NextResponse.json(
          { error: "Hanya civitas aktif BINUS @Malang yang diizinkan" },
          { status: 403 }
        );
      }
      activeRes = await prisma.reservation.findFirst({
        where: {
          userId: user.userId,
          bookingDate: todayWib,
          status: { in: ["CheckedIn", "Confirmed"] },
        },
        include: { facility: true },
        orderBy: [{ status: "asc" }, { startTime: "asc" }],
      });
    } else {
      return NextResponse.json(
        { error: "Silakan tap Binusian Card atau pindai QR Code terlebih dahulu." },
        { status: 400 }
      );
    }

    // UC-10 AF 2a: Wajib punya reservasi aktif
    if (!activeRes) {
      return NextResponse.json(
        {
          error:
            "Peminjaman ditolak: Anda belum memiliki reservasi aktif (Confirmed/CheckedIn) hari ini. Silakan buat booking terlebih dahulu.",
          code: "NO_ACTIVE_RESERVATION",
        },
        { status: 400 }
      );
    }

    const loanId = `LN-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const result = await withSqliteRetry(() =>
      prisma.$transaction(async (tx) => {
        const item = await tx.equipmentItem.findUnique({
          where: { itemId: equipmentItemId },
        });
        if (!item) {
          throw new Error("ITEM_NOT_FOUND");
        }

        // Atomic stock decrement preventing negative stock
        const decremented = await tx.equipmentItem.updateMany({
          where: {
            itemId: equipmentItemId,
            availableStock: { gte: quantity },
          },
          data: {
            availableStock: { decrement: quantity },
          },
        });

        if (decremented.count === 0) {
          const alternatives = await tx.equipmentItem.findMany({
            where: { availableStock: { gt: 0 } },
            select: { itemId: true, itemName: true, availableStock: true },
          });
          return { outOfStock: true as const, itemName: item.itemName, alternatives };
        }

        const loan = await tx.equipmentLoan.create({
          data: {
            loanId,
            reservationId: activeRes!.reservationId,
            equipmentItemId: item.itemId,
            itemName: item.itemName,
            quantity,
            status: "Borrowed",
          },
        });

        return { outOfStock: false as const, loan };
      })
    );

    if (result.outOfStock) {
      return NextResponse.json(
        {
          error: `Stok ${result.itemName} kosong atau tidak mencukupi.`,
          code: "OUT_OF_STOCK",
          alternatives: result.alternatives,
        },
        { status: 409 }
      );
    }

    await recordAuditLog({
      userId: user.userId,
      action: "EQUIPMENT_BORROWED",
      entityType: "EquipmentLoan",
      entityId: result.loan.loanId,
      details: `Pinjam ${quantity}x ${result.loan.itemName} (Reservasi ${activeRes.reservationId})`,
    });

    await notificationSender.send({
      userId: user.userId,
      channel: "System",
      title: `Peminjaman Alat ${result.loan.loanId}`,
      message: `Anda meminjam ${quantity}x ${result.loan.itemName}. Harap tap ulang kartu/QR di kiosk saat selesai bermain untuk pengembalian.`,
    });

    return NextResponse.json({ loan: result.loan }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "ITEM_NOT_FOUND") {
      return NextResponse.json({ error: "Jenis alat tidak ditemukan." }, { status: 404 });
    }
    console.error("[API /kiosk/equipment/borrow]", err);
    return NextResponse.json({ error: "Gagal memproses peminjaman alat." }, { status: 500 });
  }
}
