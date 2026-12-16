import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const existing = await prisma.scheduleBlock.findUnique({ where: { blockId: id } });
  if (!existing) {
    return NextResponse.json({ error: "Blokir jadwal tidak ditemukan." }, { status: 404 });
  }

  await prisma.scheduleBlock.delete({ where: { blockId: id } });
  await recordAuditLog({
    userId: auth.user.userId,
    action: "ADMIN_SLOT_UNBLOCKED",
    entityType: "ScheduleBlock",
    entityId: id,
    details: `Hapus blokir jadwal ${existing.blockDate} ${existing.startTime}-${existing.endTime}`,
  });

  return NextResponse.json({ ok: true });
}
