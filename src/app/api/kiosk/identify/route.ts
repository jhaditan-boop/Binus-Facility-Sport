import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma, ensureSqliteWal } from "@/lib/prisma";
import { cardReaderAdapter } from "@/lib/adapters/card-reader";
import { getHallOperatingConfigForDate, getWalkInAvailabilityForSlot } from "@/lib/services/availability";
import { formatWibDate, getCurrentOperatingSlot } from "@/lib/time";

const identifySchema = z.object({
  binusianCardId: z.string().optional(),
  qrToken: z.string().optional(),
});

export async function POST(req: Request) {
  await ensureSqliteWal();
  try {
    const body = await req.json();
    const parsed = identifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input kiosk tidak valid." }, { status: 400 });
    }

    const { binusianCardId, qrToken } = parsed.data;
    const todayWib = formatWibDate();
    let userProfile = null;

    if (qrToken && qrToken.trim()) {
      const resByQr = await prisma.reservation.findUnique({
        where: { qrToken: qrToken.trim() },
        include: { registeredUser: { include: { user: true } } },
      });
      if (!resByQr) {
        return NextResponse.json(
          { error: "QR Code reservasi tidak ditemukan." },
          { status: 404 }
        );
      }
      if (!resByQr.registeredUser.user.isActive) {
        return NextResponse.json(
          { error: "Hanya civitas aktif BINUS @Malang yang diizinkan" },
          { status: 403 }
        );
      }
      userProfile = resByQr.registeredUser.user;
    } else if (binusianCardId && binusianCardId.trim()) {
      const cardRes = await cardReaderAdapter.readByCardId(binusianCardId);
      if (!cardRes.ok || !cardRes.user) {
        return NextResponse.json({ error: cardRes.message }, { status: 403 });
      }
      const u = await prisma.user.findUnique({ where: { userId: cardRes.user.userId } });
      userProfile = u;
    } else {
      return NextResponse.json(
        { error: "Silakan tempelkan Binusian Card atau pindai Digital QR Code." },
        { status: 400 }
      );
    }

    if (!userProfile) {
      return NextResponse.json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
    }

    const activeReservations = await prisma.reservation.findMany({
      where: {
        userId: userProfile.userId,
        bookingDate: todayWib,
        status: { in: ["Confirmed", "CheckedIn"] },
      },
      include: {
        facility: true,
        checkInRecord: true,
        equipmentLoans: { orderBy: { borrowedAt: "desc" } },
      },
      orderBy: { startTime: "asc" },
    });

    const borrowedLoans = await prisma.equipmentLoan.findMany({
      where: {
        status: "Borrowed",
        reservation: { userId: userProfile.userId },
      },
      include: {
        reservation: { include: { facility: true } },
      },
      orderBy: { borrowedAt: "desc" },
    });

    // Cari lapangan kosong untuk opsi Quick Walk-In Booking (UC-4 AF 3a + aturan hall multifungsi)
    const hallCfg = await getHallOperatingConfigForDate(todayWib);
    const currentSlot = getCurrentOperatingSlot(
      hallCfg.openTime,
      hallCfg.closeTime,
      hallCfg.slotDurationMin
    );
    let walkInFacilities: Array<{
      facilityId: string;
      facilityName: string;
      sportType: string;
      locationArea: string;
    }> = [];
    let walkInUnavailableReason: string | null = null;

    if (currentSlot) {
      const walkInInfo = await getWalkInAvailabilityForSlot(
        todayWib,
        currentSlot.startTime,
        currentSlot.endTime
      );
      walkInFacilities = walkInInfo.walkInFacilities;
      walkInUnavailableReason = walkInInfo.unavailableReason;
    }

    return NextResponse.json({
      user: {
        userId: userProfile.userId,
        fullName: userProfile.fullName,
        role: userProfile.role,
        binusianCardId: userProfile.binusianCardId,
      },
      activeReservations,
      borrowedLoans,
      currentSlot,
      operatingHours: { openTime: hallCfg.openTime, closeTime: hallCfg.closeTime },
      walkInFacilities,
      walkInUnavailableReason,
    });
  } catch (err) {
    console.error("[API /kiosk/identify]", err);
    return NextResponse.json({ error: "Gagal memproses identifikasi kiosk." }, { status: 500 });
  }
}
