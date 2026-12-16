import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { diffDaysWib, generateTimeSlots } from "@/lib/time";

export interface FacilityUtilizationMetric {
  facilityId: string;
  facilityName: string;
  sportType: string;
  totalBookings: number;
  checkedInCount: number;
  utilizationPercent: number;
}

export interface HourlyDemandMetric {
  startTime: string;
  label: string;
  bookingsCount: number;
}

export interface CompiledReportMetrics {
  reportType: "Daily" | "Monthly";
  periodStart: string;
  periodEnd: string;
  facilityFilter: string | null;
  totalBookings: number;
  totalCheckIns: number;
  totalCancellations: number;
  totalNoShows: number;
  totalCompleted: number;
  noShowRatePercent: number;
  overallUtilizationRate: number;
  peakHours: string[];
  emptyMessage: string | null;
  perFacility: FacilityUtilizationMetric[];
  hourlyDistribution: HourlyDemandMetric[];
  equipmentSummary: {
    totalLoans: number;
    borrowedActive: number;
    returnedCount: number;
    topItems: Array<{ itemName: string; count: number; totalQty: number }>;
  };
  damageSummary: {
    totalTickets: number;
    openCount: number;
    inProgressCount: number;
    fixedCount: number;
  };
}

export async function compileReservationReport(params: {
  reportType: "Daily" | "Monthly";
  periodStart: string;
  periodEnd: string;
  facilityId?: string | null;
}): Promise<CompiledReportMetrics> {
  const facilityId = params.facilityId && params.facilityId !== "ALL" ? params.facilityId : null;

  const [facilities, schedules, reservations, loans, damages] = await Promise.all([
    prisma.sportsFacility.findMany({
      where: facilityId ? { facilityId } : undefined,
      orderBy: { facilityName: "asc" },
    }),
    prisma.operatingSchedule.findMany({
      where: facilityId ? { facilityId } : undefined,
      orderBy: { scheduleId: "asc" },
    }),
    prisma.reservation.findMany({
      where: {
        bookingDate: { gte: params.periodStart, lte: params.periodEnd },
        ...(facilityId ? { facilityId } : {}),
      },
      include: {
        checkInRecord: true,
        facility: true,
      },
    }),
    prisma.equipmentLoan.findMany({
      where: {
        reservation: {
          bookingDate: { gte: params.periodStart, lte: params.periodEnd },
          ...(facilityId ? { facilityId } : {}),
        },
      },
    }),
    prisma.damageReport.findMany({
      where: {
        ...(facilityId ? { facilityId } : {}),
        reportedAt: {
          gte: new Date(`${params.periodStart}T00:00:00.000+07:00`),
          lte: new Date(`${params.periodEnd}T23:59:59.999+07:00`),
        },
      },
    }),
  ]);

  const refSched = schedules[0];
  const openTime = refSched?.openTime ?? "06:00";
  const closeTime = refSched?.closeTime ?? "19:00";
  const slotDurationMin = refSched?.slotDurationMin ?? 60;
  const slotDefs = generateTimeSlots(openTime, closeTime, slotDurationMin);

  const totalDays = Math.max(1, diffDaysWib(params.periodStart, params.periodEnd) + 1);
  const slotsPerDay = Math.max(1, slotDefs.length);

  const totalBookings = reservations.length;
  const totalCheckIns = reservations.filter(
    (r) => r.status === "CheckedIn" || r.status === "Completed" || Boolean(r.checkInRecord)
  ).length;
  const totalCancellations = reservations.filter((r) => r.status === "Cancelled").length;
  const totalNoShows = reservations.filter((r) => r.status === "AutoCancelled").length;
  const totalCompleted = reservations.filter((r) => r.status === "Completed").length;

  const noShowRatePercent =
    totalBookings > 0 ? Number(((totalNoShows / totalBookings) * 100).toFixed(1)) : 0;

  const perFacility: FacilityUtilizationMetric[] = facilities.map((f) => {
    const facRes = reservations.filter((r) => r.facilityId === f.facilityId);
    const activeUsed = facRes.filter(
      (r) => r.status === "Confirmed" || r.status === "CheckedIn" || r.status === "Completed"
    ).length;
    const capacity = totalDays * slotsPerDay;
    const util = capacity > 0 ? Number(((activeUsed / capacity) * 100).toFixed(1)) : 0;
    return {
      facilityId: f.facilityId,
      facilityName: f.facilityName,
      sportType: f.sportType,
      totalBookings: facRes.length,
      checkedInCount: facRes.filter(
        (r) => r.status === "CheckedIn" || r.status === "Completed" || Boolean(r.checkInRecord)
      ).length,
      utilizationPercent: util,
    };
  });

  const totalUsedSlots = reservations.filter(
    (r) => r.status === "Confirmed" || r.status === "CheckedIn" || r.status === "Completed"
  ).length;
  // Hall multifungsi (BR #3): seluruh hall memiliki kapasitas 1 slot aktif per jam, bukan 4x
  const totalCapacity = Math.max(1, totalDays * slotsPerDay);
  const overallUtilizationRate = Math.min(
    100,
    Number(((totalUsedSlots / totalCapacity) * 100).toFixed(1))
  );

  const hourlyDistribution: HourlyDemandMetric[] = slotDefs.map((slot) => ({
    startTime: slot.startTime,
    label: `${slot.startTime}-${slot.endTime}`,
    bookingsCount: reservations.filter((r) => r.startTime === slot.startTime).length,
  }));

  const maxHourly = Math.max(0, ...hourlyDistribution.map((h) => h.bookingsCount));
  const peakHours =
    maxHourly > 0
      ? hourlyDistribution
          .filter((h) => h.bookingsCount === maxHourly)
          .map((h) => `${h.label} WIB (${h.bookingsCount})`)
      : [];

  const itemMap = new Map<string, { count: number; totalQty: number }>();
  for (const loan of loans) {
    const prev = itemMap.get(loan.itemName) ?? { count: 0, totalQty: 0 };
    itemMap.set(loan.itemName, {
      count: prev.count + 1,
      totalQty: prev.totalQty + loan.quantity,
    });
  }

  const topItems = Array.from(itemMap.entries()).map(([itemName, val]) => ({
    itemName,
    count: val.count,
    totalQty: val.totalQty,
  }));

  return {
    reportType: params.reportType,
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    facilityFilter: facilityId,
    totalBookings,
    totalCheckIns,
    totalCancellations,
    totalNoShows,
    totalCompleted,
    noShowRatePercent,
    overallUtilizationRate,
    peakHours,
    emptyMessage: totalBookings === 0 ? "0 Reservasi (Utilisasi 0%)" : null,
    perFacility,
    hourlyDistribution,
    equipmentSummary: {
      totalLoans: loans.length,
      borrowedActive: loans.filter((l) => l.status === "Borrowed").length,
      returnedCount: loans.filter((l) => l.status === "Returned").length,
      topItems,
    },
    damageSummary: {
      totalTickets: damages.length,
      openCount: damages.filter((d) => d.status === "Open").length,
      inProgressCount: damages.filter((d) => d.status === "InProgress").length,
      fixedCount: damages.filter((d) => d.status === "Fixed").length,
    },
  };
}

export function buildReportPdfBuffer(metrics: CompiledReportMetrics): Buffer {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  doc.setFontSize(14);
  doc.text("BINUS Sports Facility Booking System (@Malang)", 14, 16);
  doc.setFontSize(11);
  doc.text(
    `Laporan Reservasi ${metrics.reportType === "Daily" ? "Harian" : "Bulanan"} (${metrics.periodStart} s/d ${metrics.periodEnd})`,
    14,
    23
  );

  if (metrics.emptyMessage) {
    doc.setFontSize(10);
    doc.text(metrics.emptyMessage, 14, 32);
  }

  autoTable(doc, {
    startY: 36,
    head: [["Metrik Utama", "Nilai"]],
    body: [
      ["Total Pemesanan", String(metrics.totalBookings)],
      ["Jumlah Check-In", String(metrics.totalCheckIns)],
      ["Pembatalan Mandiri / Admin", String(metrics.totalCancellations)],
      ["No-Show (AutoCancelled)", `${metrics.totalNoShows} (${metrics.noShowRatePercent}%)`],
      ["Sesi Selesai (Completed)", String(metrics.totalCompleted)],
      ["Persentase Pemakaian Keseluruhan", `${metrics.overallUtilizationRate}%`],
      ["Jam Sibuk", metrics.peakHours.length > 0 ? metrics.peakHours.join(", ") : "-"],
      [
        "Ringkasan Peminjaman Alat",
        `Total ${metrics.equipmentSummary.totalLoans} (Borrowed: ${metrics.equipmentSummary.borrowedActive}, Returned: ${metrics.equipmentSummary.returnedCount})`,
      ],
      [
        "Ringkasan Tiket Kerusakan",
        `Total ${metrics.damageSummary.totalTickets} (Open: ${metrics.damageSummary.openCount}, InProgress: ${metrics.damageSummary.inProgressCount}, Fixed: ${metrics.damageSummary.fixedCount})`,
      ],
    ],
    headStyles: { fillColor: [29, 78, 216] },
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 115;

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [["Lapangan", "Cabang", "Total Booking", "Check-In", "Utilisasi (%)"]],
    body: metrics.perFacility.map((f) => [
      f.facilityName,
      f.sportType,
      String(f.totalBookings),
      String(f.checkedInCount),
      `${f.utilizationPercent}%`,
    ]),
    headStyles: { fillColor: [29, 78, 216] },
  });

  const afterCourtY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 170;

  autoTable(doc, {
    startY: afterCourtY + 8,
    head: [["Slot Jam (WIB)", "Jumlah Pemesanan"]],
    body: metrics.hourlyDistribution.map((h) => [h.label, String(h.bookingsCount)]),
    headStyles: { fillColor: [29, 78, 216] },
  });

  if (metrics.equipmentSummary.topItems.length > 0) {
    const afterHourY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220;
    autoTable(doc, {
      startY: afterHourY + 8,
      head: [["Peralatan Olahraga", "Jumlah Transaksi", "Total Unit Dipinjam"]],
      body: metrics.equipmentSummary.topItems.map((it) => [
        it.itemName,
        String(it.count),
        String(it.totalQty),
      ]),
      headStyles: { fillColor: [29, 78, 216] },
    });
  }

  const arrayBuf = doc.output("arraybuffer");
  return Buffer.from(arrayBuf);
}

export async function buildReportExcelBuffer(metrics: CompiledReportMetrics): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "BINUS Sports Facility Booking System";
  wb.created = new Date();

  const summarySheet = wb.addWorksheet("Ringkasan Laporan");
  summarySheet.columns = [
    { header: "Parameter", key: "label", width: 38 },
    { header: "Nilai", key: "value", width: 45 },
  ];
  summarySheet.addRows([
    { label: "Jenis Laporan", value: metrics.reportType },
    { label: "Periode", value: `${metrics.periodStart} s/d ${metrics.periodEnd}` },
    { label: "Status Data", value: metrics.emptyMessage ?? "Tersedia" },
    { label: "Total Pemesanan", value: metrics.totalBookings },
    { label: "Jumlah Check-In", value: metrics.totalCheckIns },
    { label: "Jumlah Pembatalan", value: metrics.totalCancellations },
    { label: "Jumlah No-Show (AutoCancelled)", value: metrics.totalNoShows },
    { label: "Rasio No-Show (%)", value: metrics.noShowRatePercent },
    { label: "Utilisasi Keseluruhan (%)", value: metrics.overallUtilizationRate },
    { label: "Jam Sibuk", value: metrics.peakHours.join(", ") || "-" },
    { label: "Total Peminjaman Alat", value: metrics.equipmentSummary.totalLoans },
    { label: "Alat Masih Dipinjam (Borrowed)", value: metrics.equipmentSummary.borrowedActive },
    { label: "Alat Dikembalikan (Returned)", value: metrics.equipmentSummary.returnedCount },
    { label: "Total Tiket Kerusakan", value: metrics.damageSummary.totalTickets },
    { label: "Kerusakan Open / InProgress / Fixed", value: `${metrics.damageSummary.openCount} / ${metrics.damageSummary.inProgressCount} / ${metrics.damageSummary.fixedCount}` },
  ]);

  const courtSheet = wb.addWorksheet("Utilisasi Lapangan");
  courtSheet.columns = [
    { header: "Facility ID", key: "facilityId", width: 18 },
    { header: "Nama Lapangan", key: "facilityName", width: 24 },
    { header: "Cabang Olahraga", key: "sportType", width: 16 },
    { header: "Total Booking", key: "totalBookings", width: 16 },
    { header: "Check-In", key: "checkedInCount", width: 14 },
    { header: "Utilisasi (%)", key: "utilizationPercent", width: 16 },
  ];
  courtSheet.addRows(metrics.perFacility);

  const hourSheet = wb.addWorksheet("Distribusi Jam Sibuk");
  hourSheet.columns = [
    { header: "Slot Jam (WIB)", key: "label", width: 20 },
    { header: "Jumlah Pemesanan", key: "bookingsCount", width: 20 },
  ];
  hourSheet.addRows(metrics.hourlyDistribution);

  const equipSheet = wb.addWorksheet("Ringkasan Alat");
  equipSheet.columns = [
    { header: "Nama Peralatan", key: "itemName", width: 28 },
    { header: "Jumlah Transaksi", key: "count", width: 18 },
    { header: "Total Unit Dipinjam", key: "totalQty", width: 20 },
  ];
  equipSheet.addRows(metrics.equipmentSummary.topItems);

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
