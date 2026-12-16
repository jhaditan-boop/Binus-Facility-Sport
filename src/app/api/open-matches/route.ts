import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRegisteredUser } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

const createMatchSchema = z.object({
  reservationId: z.string().min(1, "Reservasi aktif wajib dipilih."),
  title: z.string().trim().min(3, "Judul sesi minimal 3 karakter.").max(100),
  maxPlayers: z.number().int().min(1, "Minimal 1 pemain tambahan.").max(20),
});

export async function GET(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const sportType = searchParams.get("sportType");
  const date = searchParams.get("date");
  const status = searchParams.get("status");

  const matches = await prisma.openMatch.findMany({
    where: {
      ...(status && status !== "ALL" ? { status } : {}),
      reservation: {
        ...(date ? { bookingDate: date } : {}),
        ...(sportType && sportType !== "ALL"
          ? { facility: { sportType } }
          : {}),
      },
    },
    include: {
      reservation: {
        include: {
          facility: true,
          registeredUser: {
            include: {
              user: { select: { userId: true, fullName: true, role: true } },
            },
          },
        },
      },
      participants: {
        include: {
          user: { select: { userId: true, fullName: true, role: true } },
        },
        orderBy: { joinedAt: "asc" },
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  return NextResponse.json({ matches });
}

export async function POST(req: Request) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = createMatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data Open Match tidak valid." },
        { status: 400 }
      );
    }

    const reservation = await prisma.reservation.findUnique({
      where: { reservationId: parsed.data.reservationId },
      include: { facility: true, openMatch: true },
    });

    if (!reservation) {
      return NextResponse.json({ error: "Reservasi tidak ditemukan." }, { status: 404 });
    }
    if (reservation.userId !== auth.user.userId) {
      return NextResponse.json(
        { error: "Anda hanya dapat membuka Open Match untuk reservasi milik sendiri." },
        { status: 403 }
      );
    }
    if (reservation.status !== "Confirmed") {
      return NextResponse.json(
        { error: "Hanya reservasi berstatus Confirmed yang dapat membuka lobi Open Match." },
        { status: 400 }
      );
    }
    if (reservation.openMatch) {
      return NextResponse.json(
        { error: "Reservasi ini sudah memiliki lobi Open Match." },
        { status: 409 }
      );
    }

    const matchId = `OM-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    // Keputusan #6: maxPlayers = pemain tambahan yang dicari, currentPlayers mulai dari 0
    const openMatch = await prisma.openMatch.create({
      data: {
        matchId,
        reservationId: reservation.reservationId,
        title: parsed.data.title,
        maxPlayers: parsed.data.maxPlayers,
        currentPlayers: 0,
        status: "Open",
      },
      include: {
        reservation: { include: { facility: true } },
        participants: true,
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "OPEN_MATCH_CREATED",
      entityType: "OpenMatch",
      entityId: openMatch.matchId,
      details: `Buat Open Match "${openMatch.title}" untuk ${reservation.facility.facilityName} (kuota tambahan: ${openMatch.maxPlayers})`,
    });

    await notificationSender.send({
      userId: auth.user.userId,
      channel: "System",
      title: `Open Match "${openMatch.title}" Dibuka`,
      message: `Lobi Open Match pada ${reservation.facility.facilityName} (${reservation.bookingDate} ${reservation.startTime}-${reservation.endTime} WIB) kini tampil untuk civitas BINUS @Malang.`,
    });

    return NextResponse.json({ openMatch }, { status: 201 });
  } catch (err) {
    console.error("[API POST /open-matches]", err);
    return NextResponse.json({ error: "Gagal membuat lobi Open Match." }, { status: 500 });
  }
}
