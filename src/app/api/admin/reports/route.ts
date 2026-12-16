import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { compileReservationReport } from "@/lib/services/report";
import { formatWibDate } from "@/lib/time";

const saveReportSchema = z.object({
  reportType: z.enum(["Daily", "Monthly"]),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  facilityId: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const reportType = searchParams.get("reportType") === "Monthly" ? "Monthly" : "Daily";
  const todayWib = formatWibDate();
  const periodStart =
    searchParams.get("periodStart") ||
    (reportType === "Monthly" ? `${todayWib.slice(0, 7)}-01` : todayWib);
  const periodEnd = searchParams.get("periodEnd") || todayWib;
  const facilityId = searchParams.get("facilityId") || "ALL";

  if (periodStart > periodEnd) {
    return NextResponse.json(
      { error: "Tanggal mulai periode tidak boleh melewati tanggal akhir." },
      { status: 400 }
    );
  }

  const [metrics, savedReports] = await Promise.all([
    compileReservationReport({ reportType, periodStart, periodEnd, facilityId }),
    prisma.reservationReport.findMany({
      include: { administrator: { include: { user: { select: { fullName: true } } } } },
      orderBy: { generatedAt: "desc" },
      take: 20,
    }),
  ]);

  return NextResponse.json({ metrics, savedReports });
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = saveReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Parameter laporan tidak valid." }, { status: 400 });
    }
    if (parsed.data.periodStart > parsed.data.periodEnd) {
      return NextResponse.json(
        { error: "Tanggal mulai periode tidak boleh lebih besar dari tanggal akhir." },
        { status: 400 }
      );
    }

    const metrics = await compileReservationReport(parsed.data);
    const reportId = `RPT-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const report = await prisma.reservationReport.create({
      data: {
        reportId,
        adminId: auth.user.userId,
        reportType: parsed.data.reportType,
        periodStart: parsed.data.periodStart,
        periodEnd: parsed.data.periodEnd,
        totalBookings: metrics.totalBookings,
        totalCancellations: metrics.totalCancellations,
        utilizationRate: metrics.overallUtilizationRate,
        metricsJson: JSON.stringify(metrics),
      },
    });

    await recordAuditLog({
      userId: auth.user.userId,
      action: "ADMIN_REPORT_GENERATED",
      entityType: "ReservationReport",
      entityId: report.reportId,
      details: `Buat laporan ${report.reportType} (${report.periodStart} s/d ${report.periodEnd})`,
    });

    return NextResponse.json({ report, metrics }, { status: 201 });
  } catch (err) {
    console.error("[API POST /admin/reports]", err);
    return NextResponse.json({ error: "Gagal menyimpan laporan reservasi." }, { status: 500 });
  }
}
