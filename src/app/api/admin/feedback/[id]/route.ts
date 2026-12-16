import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

const responseSchema = z.object({
  adminResponse: z.string().trim().min(3, "Tanggapan admin minimal 3 karakter.").max(1000),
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
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Tanggapan tidak valid." },
        { status: 400 }
      );
    }

    const existing = await prisma.facilityFeedback.findUnique({ where: { feedbackId: id } });
    if (!existing) {
      return NextResponse.json({ error: "Masukan tidak ditemukan." }, { status: 404 });
    }

    const updated = await prisma.facilityFeedback.update({
      where: { feedbackId: id },
      data: {
        adminResponse: parsed.data.adminResponse,
        adminId: auth.user.userId,
      },
      include: {
        author: { select: { userId: true, fullName: true, role: true } },
        reviewer: { include: { user: { select: { fullName: true } } } },
      },
    });

    await notificationSender.send({
      userId: existing.userId,
      channel: "System",
      title: `Tanggapan Admin atas Kritik & Saran (${existing.feedbackId})`,
      message: `Administrator menanggapi masukan Anda: "${parsed.data.adminResponse}"`,
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_FEEDBACK_RESPONDED",
      entityType: "FacilityFeedback",
      entityId: existing.feedbackId,
      details: `Memberi tanggapan pada masukan kategori ${existing.category}`,
    });

    return NextResponse.json({ feedback: updated });
  } catch (err) {
    console.error("[API PATCH /admin/feedback/[id]]", err);
    return NextResponse.json({ error: "Gagal menyimpan tanggapan." }, { status: 500 });
  }
}
