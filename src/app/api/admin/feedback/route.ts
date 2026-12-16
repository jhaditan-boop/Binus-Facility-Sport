import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category");
  const ratingStr = searchParams.get("rating");
  const rating = ratingStr && ratingStr !== "ALL" ? Number(ratingStr) : null;

  const feedbacks = await prisma.facilityFeedback.findMany({
    where: {
      ...(category && category !== "ALL" ? { category } : {}),
      ...(rating && Number.isInteger(rating) ? { rating } : {}),
    },
    include: {
      author: {
        select: { userId: true, fullName: true, role: true, registeredUser: true },
      },
      reviewer: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ feedbacks });
}
