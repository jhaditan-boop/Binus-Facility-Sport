import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRegisteredUser } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const feedbackSchema = z.object({
  category: z.enum(["Facility", "Service", "Cleanliness"], {
    message: "Kategori masukan harus Facility, Service, atau Cleanliness.",
  }),
  rating: z
    .number({ message: "Rating wajib diisi antara 1 sampai 5." })
    .int()
    .min(1, "Rating minimal 1.")
    .max(5, "Rating maksimal 5."),
  comment: z.string().trim().min(1, "Komentar wajib diisi.").max(1000),
});

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const feedbacks = await prisma.facilityFeedback.findMany({
    where: auth.user.role === "Admin" ? undefined : { userId: auth.user.userId },
    include: {
      author: { select: { userId: true, fullName: true, role: true } },
      reviewer: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ feedbacks });
}

export async function POST(req: Request) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Harap lengkapi rating dan komentar." },
        { status: 400 }
      );
    }

    const feedbackId = `FB-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const feedback = await prisma.facilityFeedback.create({
      data: {
        feedbackId,
        userId: auth.user.userId,
        category: parsed.data.category,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "FEEDBACK_SUBMITTED",
      entityType: "FacilityFeedback",
      entityId: feedback.feedbackId,
      details: `Kritik/Saran kategori ${feedback.category} (rating ${feedback.rating}/5)`,
    });

    return NextResponse.json(
      {
        feedback,
        message: "Terima kasih atas kritik dan saran Anda untuk operasional GOR BINUS @Malang.",
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API POST /feedback]", err);
    return NextResponse.json({ error: "Gagal mengirim kritik dan saran." }, { status: 500 });
  }
}
