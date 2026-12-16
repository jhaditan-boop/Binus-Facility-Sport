import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const createFacilitySchema = z.object({
  facilityName: z.string().trim().min(3, "Nama lapangan minimal 3 karakter."),
  sportType: z.enum(["Basketball", "Futsal", "Volleyball", "Badminton"]),
  locationArea: z.string().trim().min(3, "Area lokasi wajib diisi."),
  status: z.enum(["Active", "Maintenance"]).default("Active"),
});

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = createFacilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data fasilitas tidak valid." },
        { status: 400 }
      );
    }

    const facilityId = `FAC-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

    const facility = await prisma.sportsFacility.create({
      data: {
        facilityId,
        ...parsed.data,
        schedules: {
          create: days.map((day) => ({
            scheduleId: `SCH-${facilityId}-${day.toUpperCase()}`,
            dayOfWeek: day,
            openTime: "06:00",
            closeTime: "19:00",
            slotDurationMin: 60,
            maxAdvanceDays: 3,
            checkInToleranceMin: 15,
          })),
        },
      },
      include: { schedules: true },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_FACILITY_CREATED",
      entityType: "SportsFacility",
      entityId: facility.facilityId,
      details: `Menambah fasilitas ${facility.facilityName} (${facility.sportType})`,
    });

    return NextResponse.json({ facility }, { status: 201 });
  } catch (err) {
    console.error("[API POST /admin/facilities]", err);
    return NextResponse.json({ error: "Gagal menambah fasilitas." }, { status: 500 });
  }
}
