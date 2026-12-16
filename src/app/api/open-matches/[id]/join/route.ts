import { NextResponse } from "next/server";
import { prisma, withSqliteRetry } from "@/lib/prisma";
import { requireRegisteredUser } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;

  try {
    const result = await withSqliteRetry(() =>
      prisma.$transaction(async (tx) => {
        const match = await tx.openMatch.findUnique({
          where: { matchId: id },
          include: {
            reservation: { include: { facility: true } },
            participants: true,
          },
        });

        if (!match) {
          return { ok: false as const, status: 404, error: "Lobi Open Match tidak ditemukan." };
        }
        if (match.status === "Closed" || match.reservation.status !== "Confirmed") {
          return { ok: false as const, status: 409, error: "Lobi sudah penuh / ditutup" };
        }
        if (match.reservation.userId === auth.user.userId) {
          return {
            ok: false as const,
            status: 400,
            error: "Anda adalah host lobi ini (host tidak dihitung dalam kuota tambahan).",
          };
        }
        if (match.participants.some((p) => p.userId === auth.user.userId)) {
          return {
            ok: false as const,
            status: 409,
            error: "Anda sudah bergabung di lobi Open Match ini.",
          };
        }
        if (match.status === "Full" || match.currentPlayers >= match.maxPlayers) {
          return { ok: false as const, status: 409, error: "Lobi sudah penuh / ditutup" };
        }

        // Atomic conditional increment
        const nextCount = match.currentPlayers + 1;
        const nextStatus = nextCount >= match.maxPlayers ? "Full" : "Open";

        const inc = await tx.openMatch.updateMany({
          where: {
            matchId: match.matchId,
            status: "Open",
            currentPlayers: { lt: match.maxPlayers },
          },
          data: {
            currentPlayers: { increment: 1 },
            status: nextStatus,
          },
        });

        if (inc.count === 0) {
          return { ok: false as const, status: 409, error: "Lobi sudah penuh / ditutup" };
        }

        await tx.openMatchParticipant.create({
          data: {
            matchId: match.matchId,
            userId: auth.user.userId,
          },
        });

        const updatedMatch = await tx.openMatch.findUnique({
          where: { matchId: match.matchId },
          include: {
            reservation: { include: { facility: true } },
            participants: {
              include: { user: { select: { userId: true, fullName: true } } },
            },
          },
        });

        return { ok: true as const, match: updatedMatch!, becameFull: nextStatus === "Full" };
      })
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const m = result.match;
    const notifications = [
      {
        userId: m.reservation.userId,
        channel: "System" as const,
        title: result.becameFull
          ? `Kuota Open Match "${m.title}" Penuh (Full)`
          : `Peserta Baru Bergabung di "${m.title}"`,
        message: result.becameFull
          ? `${auth.user.fullName} bergabung dan kuota (${m.currentPlayers}/${m.maxPlayers}) kini Full.`
          : `${auth.user.fullName} bergabung pada sesi ${m.reservation.facility.facilityName} (${m.currentPlayers}/${m.maxPlayers}).`,
      },
      {
        userId: auth.user.userId,
        channel: "System" as const,
        title: `Berhasil Bergabung: ${m.title}`,
        message: `Anda terdaftar pada Open Match di ${m.reservation.facility.facilityName} pada ${m.reservation.bookingDate} pukul ${m.reservation.startTime}-${m.reservation.endTime} WIB.`,
      },
    ];

    if (result.becameFull) {
      for (const p of m.participants) {
        if (p.userId !== auth.user.userId) {
          notifications.push({
            userId: p.userId,
            channel: "System" as const,
            title: `Open Match "${m.title}" Kini Full`,
            message: `Seluruh kuota pemain (${m.maxPlayers}/${m.maxPlayers}) sudah terpenuhi untuk sesi ${m.reservation.bookingDate} ${m.reservation.startTime} WIB.`,
          });
        }
      }
    }

    await notificationSender.sendBulk(notifications);
    await recordAuditLog({
      userId: auth.user.userId,
      action: "OPEN_MATCH_JOINED",
      entityType: "OpenMatch",
      entityId: m.matchId,
      details: `Bergabung ke Open Match "${m.title}" (${m.currentPlayers}/${m.maxPlayers}, status: ${m.status})`,
    });

    return NextResponse.json({ openMatch: m });
  } catch (err) {
    console.error("[API POST /open-matches/[id]/join]", err);
    return NextResponse.json({ error: "Gagal bergabung ke Open Match." }, { status: 500 });
  }
}
