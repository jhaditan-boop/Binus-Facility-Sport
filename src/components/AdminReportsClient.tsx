"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { CompiledReportMetrics } from "@/lib/services/report";

interface FacilityOption {
  facilityId: string;
  facilityName: string;
}

interface SavedReportRow {
  reportId: string;
  reportType: string;
  periodStart: string;
  periodEnd: string;
  totalBookings: number;
  totalCancellations: number;
  utilizationRate: number;
  generatedAt: string;
  administrator: { user: { fullName: string } };
}

export function AdminReportsClient({
  facilities,
  todayWib,
}: {
  facilities: FacilityOption[];
  todayWib: string;
}) {
  const [reportType, setReportType] = useState<"Daily" | "Monthly">("Daily");
  const [periodStart, setPeriodStart] = useState(todayWib);
  const [periodEnd, setPeriodEnd] = useState(todayWib);
  const [facilityId, setFacilityId] = useState("ALL");

  const [metrics, setMetrics] = useState<CompiledReportMetrics | null>(null);
  const [savedReports, setSavedReports] = useState<SavedReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        reportType,
        periodStart,
        periodEnd,
        facilityId,
      });
      const res = await fetch(`/api/admin/reports?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyusun laporan reservasi.");
      setMetrics(data.metrics);
      setSavedReports(data.savedReports ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [reportType, periodStart, periodEnd, facilityId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleReportTypeChange = (nextType: "Daily" | "Monthly") => {
    setReportType(nextType);
    if (nextType === "Daily") {
      setPeriodStart(todayWib);
      setPeriodEnd(todayWib);
    } else {
      setPeriodStart(`${todayWib.slice(0, 7)}-01`);
      setPeriodEnd(todayWib);
    }
  };

  const handleSaveSnapshot = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportType, periodStart, periodEnd, facilityId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan arsip laporan.");
      setNotice({ type: "ok", text: `Arsip laporan ${data.report.reportId} berhasil disimpan.` });
      await loadReport();
    } catch (e) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Gagal menyimpan laporan.",
      });
    } finally {
      setSaving(false);
    }
  };

  const exportUrl = (format: "pdf" | "xlsx") =>
    `/api/admin/reports/export?format=${format}&reportType=${reportType}&periodStart=${encodeURIComponent(
      periodStart
    )}&periodEnd=${encodeURIComponent(periodEnd)}&facilityId=${encodeURIComponent(facilityId)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Laporan Reservasi Harian & Bulanan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ringkasan pemakaian lapangan, check-in, pembatalan, no-show, jam sibuk, pinjaman alat, tiket kerusakan, serta ekspor PDF/Excel.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={exportUrl("pdf")}
            className="min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-xs font-bold inline-flex items-center hover:bg-binus-navy-dark"
          >
            Export PDF
          </a>
          <a
            href={exportUrl("xlsx")}
            className="min-h-[44px] px-4 rounded-md bg-binus-orange text-slate-900 text-xs font-bold inline-flex items-center hover:bg-amber-400 transition-colors"
          >
            Export Excel (.xlsx)
          </a>
        </div>
      </div>

      {/* Filter Periode & Lapangan */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label htmlFor="rpt-type" className="block text-xs font-semibold text-slate-700 mb-1">
            Jenis Laporan
          </label>
          <select
            id="rpt-type"
            value={reportType}
            onChange={(e) => handleReportTypeChange(e.target.value as "Daily" | "Monthly")}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="Daily">Daily (Harian)</option>
            <option value="Monthly">Monthly (Bulanan)</option>
          </select>
        </div>
        <div>
          <label htmlFor="rpt-start" className="block text-xs font-semibold text-slate-700 mb-1">
            Dari Tanggal
          </label>
          <input
            id="rpt-start"
            type="date"
            value={periodStart}
            onChange={(e) => setPeriodStart(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label htmlFor="rpt-end" className="block text-xs font-semibold text-slate-700 mb-1">
            Sampai Tanggal
          </label>
          <input
            id="rpt-end"
            type="date"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label htmlFor="rpt-fac" className="block text-xs font-semibold text-slate-700 mb-1">
            Filter Lapangan
          </label>
          <select
            id="rpt-fac"
            value={facilityId}
            onChange={(e) => setFacilityId(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Lapangan</option>
            {facilities.map((f) => (
              <option key={f.facilityId} value={f.facilityId}>
                {f.facilityName}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={saving || loading}
          onClick={handleSaveSnapshot}
          className="min-h-[44px] px-4 rounded-md border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 hover:bg-slate-100"
        >
          {saving ? "Menyimpan..." : "Simpan Arsip Laporan"}
        </button>
      </section>

      {notice && (
        <div
          role={notice.type === "err" ? "alert" : "status"}
          className={`rounded-lg border p-3.5 text-sm font-semibold ${
            notice.type === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Menghitung metrik laporan...
        </div>
      )}

      {!loading && error && (
        <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={loadReport}
            className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!loading && !error && metrics && (
        <div className="space-y-6">
          {metrics.emptyMessage && (
            <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm font-bold text-slate-800">
              {metrics.emptyMessage}
            </div>
          )}

          {/* Ringkasan Metrik Nyata dari Database */}
          <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Pemesanan</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{metrics.totalBookings}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Jumlah Check-In</p>
              <p className="mt-1 text-2xl font-bold text-emerald-800">{metrics.totalCheckIns}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Pembatalan</p>
              <p className="mt-1 text-2xl font-bold text-rose-800">{metrics.totalCancellations}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">No-Show ({metrics.noShowRatePercent}%)</p>
              <p className="mt-1 text-2xl font-bold text-amber-900">{metrics.totalNoShows}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4 col-span-2 md:col-span-1">
              <p className="text-xs text-slate-500">Utilisasi Total</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {metrics.overallUtilizationRate}%
              </p>
            </div>
          </section>

          {/* Grafik Utilisasi per Lapangan & Jam Sibuk */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Seberapa Tinggi Pemakaian Tiap Lapangan pada Periode Ini?
              </h2>
              <div className="space-y-3">
                {metrics.perFacility.map((f) => (
                  <div key={f.facilityId} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-800">
                      <span>{f.facilityName}</span>
                      <span>
                        {f.totalBookings} booking ({f.utilizationPercent}%)
                      </span>
                    </div>
                    <div className="w-full h-3.5 bg-slate-100 rounded overflow-hidden border border-slate-200">
                      <div
                        className="h-full bg-binus-navy"
                        style={{ width: `${Math.min(100, Math.max(0, f.utilizationPercent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Distribusi Permintaan Lapangan per Jam
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Jam sibuk utama:{" "}
                  {metrics.peakHours.length > 0 ? metrics.peakHours.join(", ") : "Belum ada pemesanan"}
                </p>
              </div>
              <div className="space-y-2">
                {(() => {
                  const maxH = Math.max(1, ...metrics.hourlyDistribution.map((h) => h.bookingsCount));
                  return metrics.hourlyDistribution.map((h) => (
                    <div key={h.startTime} className="grid grid-cols-12 items-center gap-2 text-xs">
                      <span className="col-span-4 font-mono text-slate-700">{h.label}</span>
                      <div className="col-span-6 h-3 bg-slate-100 rounded overflow-hidden">
                        <div
                          className="h-full bg-binus-orange ring-1 ring-inset ring-amber-600/40"
                          style={{ width: `${Math.round((h.bookingsCount / maxH) * 100)}%` }}
                        />
                      </div>
                      <span className="col-span-2 text-right font-bold text-slate-900">
                        {h.bookingsCount}
                      </span>
                    </div>
                  ));
                })()}
              </div>
            </section>
          </div>

          {/* Ringkasan Pinjam Alat & Tiket Kerusakan */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                Ringkasan Peminjaman Alat
              </h2>
              <p className="text-sm text-slate-700">
                Total transaksi: <span className="font-bold">{metrics.equipmentSummary.totalLoans}</span>{" "}
                (Borrowed: {metrics.equipmentSummary.borrowedActive}, Returned:{" "}
                {metrics.equipmentSummary.returnedCount})
              </p>
              {metrics.equipmentSummary.topItems.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
                  {metrics.equipmentSummary.topItems.map((it) => (
                    <li key={it.itemName}>
                      {it.itemName}: {it.count} transaksi ({it.totalQty} unit)
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                Ringkasan Tiket Kerusakan
              </h2>
              <p className="text-sm text-slate-700">
                Total tiket masuk: <span className="font-bold">{metrics.damageSummary.totalTickets}</span>
              </p>
              <p className="text-xs text-slate-600">
                Open: {metrics.damageSummary.openCount} | InProgress:{" "}
                {metrics.damageSummary.inProgressCount} | Fixed: {metrics.damageSummary.fixedCount}
              </p>
            </section>
          </div>

          {/* Arsip Laporan Tersimpan */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Arsip Laporan Tersimpan
            </h2>
            {savedReports.length === 0 ? (
              <p className="text-sm text-slate-500">
                Belum ada arsip laporan yang disimpan. Tekan &quot;Simpan Arsip Laporan&quot; untuk mencatat ringkasan periode aktif.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 font-bold">Report ID</th>
                      <th className="p-2.5 font-bold">Jenis</th>
                      <th className="p-2.5 font-bold">Periode</th>
                      <th className="p-2.5 font-bold">Booking</th>
                      <th className="p-2.5 font-bold">Batal</th>
                      <th className="p-2.5 font-bold">Utilisasi</th>
                      <th className="p-2.5 font-bold">Dibuat Oleh</th>
                      <th className="p-2.5 font-bold">Waktu Dibuat (WIB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {savedReports.map((sr) => (
                      <tr key={sr.reportId}>
                        <td className="p-2.5 font-mono">{sr.reportId}</td>
                        <td className="p-2.5">{sr.reportType}</td>
                        <td className="p-2.5">
                          {sr.periodStart} s/d {sr.periodEnd}
                        </td>
                        <td className="p-2.5 font-bold">{sr.totalBookings}</td>
                        <td className="p-2.5">{sr.totalCancellations}</td>
                        <td className="p-2.5 font-bold">{sr.utilizationRate}%</td>
                        <td className="p-2.5">{sr.administrator.user.fullName}</td>
                        <td className="p-2.5 text-slate-500 whitespace-nowrap">
                          {new Date(sr.generatedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
