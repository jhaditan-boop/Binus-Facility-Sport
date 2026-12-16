import { NextResponse } from "next/server";
import { z } from "zod";
import { createWalkInReservation, DomainError } from "@/lib/services/reservation";

const walkInSchema = z.object({
  binusianCardId: z.string().min(1, "ID Binusian Card wajib diisi."),
  facilityId: z.string().min(1, "Lapangan wajib dipilih."),
  kioskTerminalId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = walkInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input Walk-In tidak valid." },
        { status: 400 }
      );
    }

    const reservation = await createWalkInReservation(parsed.data);
    return NextResponse.json(
      {
        reservation,
        message: `Quick Walk-In & Check-In Berhasil - ${reservation.facility.facilityName}`,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error("[API /kiosk/walk-in]", err);
    return NextResponse.json({ error: "Gagal memproses Quick Walk-In." }, { status: 500 });
  }
}
