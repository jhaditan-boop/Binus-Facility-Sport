import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const facilities = await prisma.sportsFacility.findMany({
    include: {
      schedules: {
        orderBy: { dayOfWeek: "asc" },
      },
    },
    orderBy: { facilityName: "asc" },
  });

  return NextResponse.json({ facilities });
}
