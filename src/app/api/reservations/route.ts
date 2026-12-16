import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRegisteredUser } from "@/lib/session";
import { createReservationAtomic, DomainError } from "@/lib/services/reservation";

const createBookingSchema = z.object({
  facilityId: z.string().min(1, "Lapangan wajib dipilih."),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid."),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Format jam mulai tidak valid."),
});

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status");

  const reservations = await prisma.reservation.findMany({
    where: {
      userId: auth.user.userId,
      ...(statusFilter && statusFilter !== "ALL" ? { status: statusFilter } : {}),
    },
    include: {
      facility: true,
      checkInRecord: true,
      openMatch: {
        include: {
          participants: {
            include: { user: { select: { userId: true, fullName: true } } },
          },
        },
      },
      equipmentLoans: true,
    },
    orderBy: [{ bookingDate: "desc" }, { startTime: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ reservations });
}

export async function POST(req: Request) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input reservasi tidak valid." },
        { status: 400 }
      );
    }

    const reservation = await createReservationAtomic({
      userId: auth.user.userId,
      facilityId: parsed.data.facilityId,
      bookingDate: parsed.data.bookingDate,
      startTime: parsed.data.startTime,
    });

    return NextResponse.json({ reservation }, { status: 201 });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message, code: err.code, ...err.extra },
        { status: err.status }
      );
    }
    console.error("[API POST /reservations]", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat menyimpan reservasi." },
      { status: 500 }
    );
  }
}
