import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const updateScheduleSchema = z.object({
  facilityId: z.string().optional(), // jika kosong atau "ALL", perbarui semua 4 lapangan
  openTime: z.string().regex(/^\d{2}:\d{2}$/, "Format jam buka harus HH:MM."),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/, "Format jam tutup harus HH:MM."),
  slotDurationMin: z.number().int().min(30).max(120).default(60),
  maxAdvanceDays: z.number().int().min(0).max(30),
  checkInToleranceMin: z
    .number()
    .int()
    .min(15, "Toleransi check-in minimal 15 menit sesuai dokumen.")
    .max(20, "Toleransi check-in maksimal 20 menit sesuai dokumen."),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const schedules = await prisma.operatingSchedule.findMany({
    include: { facility: true },
    orderBy: [{ facilityId: "asc" }, { dayOfWeek: "asc" }],
  });

  return NextResponse.json({ schedules });
}

export async function PATCH(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = updateScheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Pengaturan jadwal tidak valid." },
        { status: 400 }
      );
    }

    if (parsed.data.openTime >= parsed.data.closeTime) {
      return NextResponse.json(
        { error: "Jam buka harus lebih awal daripada jam tutup." },
        { status: 400 }
      );
    }

    const where =
      parsed.data.facilityId && parsed.data.facilityId !== "ALL"
        ? { facilityId: parsed.data.facilityId }
        : {};

    const updated = await prisma.operatingSchedule.updateMany({
      where,
      data: {
        openTime: parsed.data.openTime,
        closeTime: parsed.data.closeTime,
        slotDurationMin: parsed.data.slotDurationMin,
        maxAdvanceDays: parsed.data.maxAdvanceDays,
        checkInToleranceMin: parsed.data.checkInToleranceMin,
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_SCHEDULE_UPDATED",
      entityType: "OperatingSchedule",
      entityId: parsed.data.facilityId || "ALL",
      details: `Jam ${parsed.data.openTime}-${parsed.data.closeTime}, H-${parsed.data.maxAdvanceDays}, toleransi check-in ${parsed.data.checkInToleranceMin} mnt (${updated.count} baris)`,
    });

    return NextResponse.json({ updatedCount: updated.count });
  } catch (err) {
    console.error("[API PATCH /admin/schedules]", err);
    return NextResponse.json({ error: "Gagal memperbarui jadwal operasional." }, { status: 500 });
  }
}
