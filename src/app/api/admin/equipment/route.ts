import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const createEquipmentSchema = z.object({
  itemName: z.string().trim().min(2, "Nama alat minimal 2 karakter."),
  category: z.enum(["Ball", "Shuttle", "Net"]),
  totalStock: z.number().int().min(0, "Stok total minimal 0."),
});

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = createEquipmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data alat tidak valid." },
        { status: 400 }
      );
    }

    const itemId = `EQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const item = await prisma.equipmentItem.create({
      data: {
        itemId,
        itemName: parsed.data.itemName,
        category: parsed.data.category,
        totalStock: parsed.data.totalStock,
        availableStock: parsed.data.totalStock,
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_EQUIPMENT_CREATED",
      entityType: "EquipmentItem",
      entityId: item.itemId,
      details: `Tambah peralatan ${item.itemName} (stok: ${item.totalStock})`,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("[API POST /admin/equipment]", err);
    return NextResponse.json(
      { error: "Gagal menambah peralatan (pastikan nama alat unik)." },
      { status: 400 }
    );
  }
}
