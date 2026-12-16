import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import {
  buildReportExcelBuffer,
  buildReportPdfBuffer,
  compileReservationReport,
} from "@/lib/services/report";
import { formatWibDate } from "@/lib/time";

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const reportType = searchParams.get("reportType") === "Monthly" ? "Monthly" : "Daily";
  const todayWib = formatWibDate();
  const periodStart =
    searchParams.get("periodStart") ||
    (reportType === "Monthly" ? `${todayWib.slice(0, 7)}-01` : todayWib);
  const periodEnd = searchParams.get("periodEnd") || todayWib;
  const facilityId = searchParams.get("facilityId") || "ALL";

  if (periodStart > periodEnd) {
    return NextResponse.json(
      { error: "Rentang tanggal laporan tidak valid." },
      { status: 400 }
    );
  }

  const metrics = await compileReservationReport({
    reportType,
    periodStart,
    periodEnd,
    facilityId,
  });

  await recordAuditLog({
    userId: auth.user.userId,
    action: "ADMIN_REPORT_EXPORTED",
    entityType: "ReservationReport",
    entityId: `${reportType}-${periodStart}-${periodEnd}`,
    details: `Ekspor laporan ${reportType} format ${format.toUpperCase()}`,
  });

  if (format === "xlsx") {
    const buf = await buildReportExcelBuffer(metrics);
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="laporan-gor-${reportType.toLowerCase()}-${periodStart}-${periodEnd}.xlsx"`,
      },
    });
  }

  const pdfBuf = buildReportPdfBuffer(metrics);
  return new Response(new Uint8Array(pdfBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="laporan-gor-${reportType.toLowerCase()}-${periodStart}-${periodEnd}.pdf"`,
    },
  });
}
