import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const updateEquipmentSchema = z.object({
  totalStock: z.number().int().min(0).optional(),
  availableStock: z.number().int().min(0).optional(),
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
    const parsed = updateEquipmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data stok tidak valid." },
        { status: 400 }
      );
    }

    const existing = await prisma.equipmentItem.findUnique({ where: { itemId: id } });
    if (!existing) {
      return NextResponse.json({ error: "Peralatan tidak ditemukan." }, { status: 404 });
    }

    const newTotal = parsed.data.totalStock ?? existing.totalStock;
    const newAvail = Math.min(
      newTotal,
      parsed.data.availableStock ?? existing.availableStock
    );

    const item = await prisma.equipmentItem.update({
      where: { itemId: id },
      data: {
        totalStock: newTotal,
        availableStock: newAvail,
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_EQUIPMENT_UPDATED",
      entityType: "EquipmentItem",
      entityId: item.itemId,
      details: `Update stok ${item.itemName}: tersedia ${item.availableStock}/${item.totalStock}`,
    });

    return NextResponse.json({ item });
  } catch (err) {
    console.error("[API PATCH /admin/equipment/[id]]", err);
    return NextResponse.json({ error: "Gagal memperbarui stok alat." }, { status: 500 });
  }
}
