import { NextResponse } from "next/server";
import { z } from "zod";
import { getHallOperatingConfigForDate, getWalkInAvailabilityForSlot } from "@/lib/services/availability";
import { checkInAtKiosk, DomainError } from "@/lib/services/reservation";
import { formatWibDate, getCurrentOperatingSlot } from "@/lib/time";

const checkInSchema = z.object({
  binusianCardId: z.string().optional(),
  qrToken: z.string().optional(),
  kioskTerminalId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = checkInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Input Check-In tidak valid." }, { status: 400 });
    }

    const result = await checkInAtKiosk(parsed.data);

    if (result.status === "NO_ACTIVE_RESERVATION") {
      const todayWib = formatWibDate();
      const hallCfg = await getHallOperatingConfigForDate(todayWib);
      const currentSlot =
        result.currentSlot ??
        getCurrentOperatingSlot(hallCfg.openTime, hallCfg.closeTime, hallCfg.slotDurationMin);
      let walkInFacilities: Array<{
        facilityId: string;
        facilityName: string;
        sportType: string;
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
        ...result,
        operatingHours: { openTime: hallCfg.openTime, closeTime: hallCfg.closeTime },
        walkInFacilities,
        walkInUnavailableReason,
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error("[API /kiosk/check-in]", err);
    return NextResponse.json({ error: "Gagal memproses Check-In di kiosk." }, { status: 500 });
  }
}
