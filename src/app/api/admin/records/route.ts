import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date") || "";
  const facilityId = searchParams.get("facilityId") || "";
  const query = (searchParams.get("q") || "").trim().toLowerCase();
  const status = searchParams.get("status") || "";

  const [reservationsRaw, loansRaw, damagesRaw, auditLogs] = await Promise.all([
    prisma.reservation.findMany({
      where: {
        ...(date ? { bookingDate: date } : {}),
        ...(facilityId && facilityId !== "ALL" ? { facilityId } : {}),
        ...(status && status !== "ALL" ? { status } : {}),
      },
      include: {
        facility: true,
        checkInRecord: true,
        registeredUser: {
          include: {
            user: { select: { userId: true, fullName: true, email: true, role: true } },
          },
        },
        equipmentLoans: true,
      },
      orderBy: [{ bookingDate: "desc" }, { startTime: "desc" }, { createdAt: "desc" }],
    }),
    prisma.equipmentLoan.findMany({
      where: {
        ...(status && (status === "Borrowed" || status === "Returned") ? { status } : {}),
        reservation: {
          ...(date ? { bookingDate: date } : {}),
          ...(facilityId && facilityId !== "ALL" ? { facilityId } : {}),
        },
      },
      include: {
        equipmentItem: true,
        reservation: {
          include: {
            facility: true,
            registeredUser: {
              include: { user: { select: { userId: true, fullName: true, role: true } } },
            },
          },
        },
      },
      orderBy: { borrowedAt: "desc" },
    }),
    prisma.damageReport.findMany({
      where: {
        ...(facilityId && facilityId !== "ALL" ? { facilityId } : {}),
        ...(status && ["Open", "InProgress", "Fixed"].includes(status) ? { status } : {}),
      },
      include: {
        facility: true,
        reporter: {
          include: { registeredUser: true },
        },
        reviewer: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { reportedAt: "desc" },
    }),
    prisma.auditLog.findMany({
      include: {
        user: { select: { fullName: true, role: true } },
      },
      orderBy: { timestamp: "desc" },
      take: 150,
    }),
  ]);

  const matchQuery = (name?: string, nim?: string, id?: string) => {
    if (!query) return true;
    return (
      (name || "").toLowerCase().includes(query) ||
      (nim || "").toLowerCase().includes(query) ||
      (id || "").toLowerCase().includes(query)
    );
  };

  const reservations = reservationsRaw.filter((r) =>
    matchQuery(r.registeredUser.user.fullName, r.registeredUser.nimOrNik, r.reservationId)
  );
  const loans = loansRaw.filter((l) =>
    matchQuery(
      l.reservation.registeredUser.user.fullName,
      l.reservation.registeredUser.nimOrNik,
      l.loanId
    )
  );
  const damages = damagesRaw.filter((d) =>
    matchQuery(d.reporter.fullName, d.reporter.registeredUser?.nimOrNik, d.reportId)
  );

  return NextResponse.json({
    reservations,
    loans,
    damages,
    auditLogs,
    openDamageCount: damagesRaw.filter((d) => d.status === "Open").length,
  });
}
