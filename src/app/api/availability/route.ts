import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/session";
import { getFacilityAvailability } from "@/lib/services/availability";
import { formatWibDate } from "@/lib/time";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const facilityId = searchParams.get("facilityId") || "FAC-BADMINTON";
  const date = searchParams.get("date") || formatWibDate();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json(
      { error: "Format tanggal harus YYYY-MM-DD." },
      { status: 400 }
    );
  }

  const result = await getFacilityAvailability({
    facilityId,
    date,
    currentUserId: auth.user.userId,
  });

  if (!result) {
    return NextResponse.json({ error: "Lapangan tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json(result);
}
