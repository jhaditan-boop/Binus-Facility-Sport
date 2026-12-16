import { NextResponse } from "next/server";
import { requireRegisteredUser } from "@/lib/session";
import { cancelReservationByUser, DomainError } from "@/lib/services/reservation";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const reservation = await cancelReservationByUser({
      reservationId: id,
      userId: auth.user.userId,
    });
    return NextResponse.json({ reservation });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error("[API POST /reservations/[id]/cancel]", err);
    return NextResponse.json(
      { error: "Gagal membatalkan reservasi." },
      { status: 500 }
    );
  }
}
