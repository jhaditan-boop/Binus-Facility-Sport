"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { CloseIcon } from "@/components/Icons";

interface FacilityOption {
  facilityId: string;
  facilityName: string;
}

interface BookingRecord {
  reservationId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  cancelReason: string | null;
  facility: { facilityName: string };
  registeredUser: {
    nimOrNik: string;
    user: { fullName: string; email: string; role: string };
  };
  checkInRecord: { method: string; kioskTerminalId: string } | null;
}

interface LoanRecord {
  loanId: string;
  itemName: string;
  quantity: number;
  status: string;
  borrowedAt: string;
  returnedAt: string | null;
  reservation: {
    reservationId: string;
    facility: { facilityName: string };
    registeredUser: { nimOrNik: string; user: { fullName: string } };
  };
}

interface DamageRecord {
  reportId: string;
  description: string;
  photoUrl: string;
  severity: "Low" | "Med" | "High";
  status: "Open" | "InProgress" | "Fixed";
  reportedAt: string;
  facility: { facilityId: string; facilityName: string; status: string };
  reporter: { fullName: string; registeredUser: { nimOrNik: string } | null };
}

interface AuditLogRecord {
  logId: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  timestamp: string;
  user: { fullName: string; role: string } | null;
}

export function AdminRecordsClient({ facilities }: { facilities: FacilityOption[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<"bookings" | "loans" | "damages" | "audit">("bookings");
  const [dateFilter, setDateFilter] = useState("");
  const [facilityFilter, setFacilityFilter] = useState("ALL");
  const [queryFilter, setQueryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [reservations, setReservations] = useState<BookingRecord[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [damages, setDamages] = useState<DamageRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [maintenancePrompt, setMaintenancePrompt] = useState<{
    reportId: string;
    nextStatus: "Open" | "InProgress" | "Fixed";
    message: string;
    affected: Array<{ reservationId: string; userName: string; bookingDate: string; startTime: string }>;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t === "damages" || t === "loans" || t === "audit" || t === "bookings") {
        setTab(t);
      }
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (dateFilter) qs.set("date", dateFilter);
      if (facilityFilter !== "ALL") qs.set("facilityId", facilityFilter);
      if (queryFilter.trim()) qs.set("q", queryFilter.trim());
      if (statusFilter !== "ALL") qs.set("status", statusFilter);

      const res = await fetch(`/api/admin/records?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat catatan operasional.");
      setReservations(data.reservations ?? []);
      setLoans(data.loans ?? []);
      setDamages(data.damages ?? []);
      setAuditLogs(data.auditLogs ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, facilityFilter, queryFilter, statusFilter]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    if (!cancelTarget && !maintenancePrompt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCancelTarget(null);
        setMaintenancePrompt(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelTarget, maintenancePrompt]);

  const handleAdminCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setNotice(null);
    const res = await fetch(`/api/admin/reservations/${cancelTarget.reservationId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: cancelReason }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal membatalkan reservasi." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Reservasi ${cancelTarget.reservationId} dibatalkan oleh Admin dan slot dilepas.`,
    });
    setCancelTarget(null);
    setCancelReason("");
    await loadRecords();
  };

  const handleManualCheckIn = async (reservationId: string) => {
    setNotice(null);
    const res = await fetch(`/api/admin/reservations/${reservationId}/manual-check-in`, {
      method: "POST",
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Check-In manual gagal." });
      return;
    }
    setNotice({ type: "ok", text: `Check-In manual berhasil untuk ${reservationId}.` });
    await loadRecords();
  };

  const handleConfirmLoanReturn = async (loanId: string) => {
    setNotice(null);
    const res = await fetch(`/api/admin/equipment-loans/${loanId}/return`, { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal konfirmasi pengembalian." });
      return;
    }
    setNotice({ type: "ok", text: `Pengembalian alat ${loanId} dikonfirmasi (Returned).` });
    await loadRecords();
  };

  const handleUpdateDamage = async (
    reportId: string,
    nextStatus: "Open" | "InProgress" | "Fixed",
    setFacilityMaintenance = false,
    confirmCancelAffected = false
  ) => {
    setNotice(null);
    const res = await fetch(`/api/admin/damage-reports/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: nextStatus,
        setFacilityMaintenance,
        confirmCancelAffected,
      }),
    });
    const json = await res.json();
    if (res.status === 409 && json.requiresConfirmation) {
      setMaintenancePrompt({
        reportId,
        nextStatus,
        message: json.message,
        affected: json.affectedReservations ?? [],
      });
      return;
    }
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal memperbarui status kerusakan." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Tiket ${reportId} diperbarui ke ${nextStatus}${
        setFacilityMaintenance ? " dan lapangan diubah ke status Maintenance" : ""
      }.`,
    });
    await loadRecords();
    router.refresh();
  };

  const handleRunScheduler = async () => {
    setNotice(null);
    const res = await fetch("/api/scheduler/run", { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: "Gagal menjalankan scheduler." });
      return;
    }
    const s = json.summary;
    setNotice({
      type: "ok",
      text: `Scheduler dijalankan: AutoCancelled=${s.autoCancelledIds.length}, Completed=${s.completedIds.length}, Reminder=${s.remindersSentIds.length}.`,
    });
    await loadRecords();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Catatan Operasional GOR
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Pantau dan kelola catatan booking, peminjaman alat, tiket kerusakan fasilitas, serta audit log sistem.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunScheduler}
          className="min-h-[44px] px-4 rounded-md border border-slate-300 bg-white text-xs font-bold text-binus-navy hover:bg-slate-50"
        >
          Jalankan Sinkronisasi Scheduler
        </button>
      </div>

      {/* Tab */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kategori Catatan Operasional">
        {[
          { id: "bookings", label: `Catatan Booking (${reservations.length})` },
          { id: "loans", label: `Peminjaman Alat (${loans.length})` },
          { id: "damages", label: `Tiket Kerusakan (${damages.length})` },
          { id: "audit", label: `Audit Log (${auditLogs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id as typeof tab);
              setStatusFilter("ALL");
            }}
            className={`min-h-[44px] px-4 rounded-md border text-sm font-bold ${
              tab === t.id
                ? "bg-binus-navy text-white border-binus-navy-dark"
                : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      {tab !== "audit" && (
      <section className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="rec-date" className="block text-xs font-semibold text-slate-700 mb-1">
            Tanggal
          </label>
          <input
            id="rec-date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label htmlFor="rec-fac" className="block text-xs font-semibold text-slate-700 mb-1">
            Lapangan
          </label>
          <select
            id="rec-fac"
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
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
        <div>
          <label htmlFor="rec-query" className="block text-xs font-semibold text-slate-700 mb-1">
            Cari Nama / NIM / ID
          </label>
          <input
            id="rec-query"
            type="text"
            value={queryFilter}
            onChange={(e) => setQueryFilter(e.target.value)}
            placeholder="Ketik nama, NIM, atau ID..."
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label htmlFor="rec-status" className="block text-xs font-semibold text-slate-700 mb-1">
            Status
          </label>
          <select
            id="rec-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Status</option>
            {tab === "bookings" && (
              <>
                <option value="Confirmed">Confirmed</option>
                <option value="CheckedIn">CheckedIn</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
                <option value="AutoCancelled">AutoCancelled</option>
              </>
            )}
            {tab === "loans" && (
              <>
                <option value="Borrowed">Borrowed</option>
                <option value="Returned">Returned</option>
              </>
            )}
            {tab === "damages" && (
              <>
                <option value="Open">Open</option>
                <option value="InProgress">InProgress</option>
                <option value="Fixed">Fixed</option>
              </>
            )}
          </select>
        </div>
      </section>
      )}

      {notice && (
        <div
          role="alert"
          className={`rounded-lg border p-4 text-sm font-semibold ${
            notice.type === "ok"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Memuat catatan operasional...
        </div>
      )}

      {!loading && error && (
        <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={loadRecords}
            className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* TAB 1: Catatan Booking */}
      {!loading && !error && tab === "bookings" && (
        <div className="space-y-3">
          {reservations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
              Tidak ada catatan reservasi yang sesuai dengan filter.
            </div>
          ) : (
            reservations.map((r) => (
              <article
                key={r.reservationId}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-xs font-bold text-slate-700">
                      {r.reservationId}
                    </code>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="text-base font-bold text-slate-900">
                    {r.facility.facilityName} | {r.bookingDate} ({r.startTime} - {r.endTime} WIB)
                  </p>
                  <p className="text-xs text-slate-700">
                    Pemesan: <span className="font-semibold">{r.registeredUser.user.fullName}</span>{" "}
                    ({r.registeredUser.user.role} - {r.registeredUser.nimOrNik})
                  </p>
                  {r.checkInRecord && (
                    <p className="text-xs text-emerald-800">
                      Check-In: {r.checkInRecord.method} ({r.checkInRecord.kioskTerminalId})
                    </p>
                  )}
                  {r.cancelReason && (
                    <p className="text-xs text-rose-800">Alasan: {r.cancelReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {r.status === "Completed" ? (
                    <span className="px-3 py-2 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                      Terkunci (Completed)
                    </span>
                  ) : (
                    <>
                      {r.status === "Confirmed" && (
                        <button
                          type="button"
                          onClick={() => handleManualCheckIn(r.reservationId)}
                          className="min-h-[44px] px-3.5 rounded-md bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                        >
                          Check-In Manual
                        </button>
                      )}
                      {(r.status === "Confirmed" || r.status === "CheckedIn") && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(r);
                            setCancelReason("");
                          }}
                          className="min-h-[44px] px-3.5 rounded-md border border-rose-300 bg-rose-50 text-rose-900 text-xs font-bold hover:bg-rose-100"
                        >
                          Batalkan Darurat
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 2: Peminjaman Alat */}
      {!loading && !error && tab === "loans" && (
        <div className="space-y-3">
          {loans.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
              Tidak ada data peminjaman alat yang sesuai dengan filter.
            </div>
          ) : (
            loans.map((l) => (
              <article
                key={l.loanId}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-xs text-slate-500">{l.loanId}</code>
                    <StatusBadge status={l.status} />
                  </div>
                  <p className="text-base font-bold text-slate-900">
                    {l.quantity}x {l.itemName}
                  </p>
                  <p className="text-xs text-slate-700">
                    Peminjam: {l.reservation.registeredUser.user.fullName} ({l.reservation.registeredUser.nimOrNik}) |{" "}
                    {l.reservation.facility.facilityName}
                  </p>
                  <p className="text-xs text-slate-500">
                    Dipinjam: {new Date(l.borrowedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
                    {l.returnedAt
                      ? ` · Dikembalikan: ${new Date(l.returnedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB`
                      : ""}
                  </p>
                </div>

                {l.status === "Borrowed" && (
                  <button
                    type="button"
                    onClick={() => handleConfirmLoanReturn(l.loanId)}
                    className="min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-xs font-bold hover:bg-binus-navy-dark"
                  >
                    Konfirmasi Pengembalian (Returned)
                  </button>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 3: Tiket Kerusakan */}
      {!loading && !error && tab === "damages" && (
        <div className="space-y-3">
          {damages.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
              Tidak ada tiket kerusakan yang sesuai dengan filter.
            </div>
          ) : (
            damages.map((d) => (
              <article
                key={d.reportId}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row gap-4"
              >
                <img
                  src={d.photoUrl}
                  alt={`Foto kerusakan ${d.facility.facilityName}`}
                  width={140}
                  height={105}
                  className="w-full md:w-36 h-28 object-cover rounded border border-slate-200 bg-slate-100 shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <code className="font-mono text-xs text-slate-500">{d.reportId}</code>
                      <h3 className="text-base font-bold text-slate-900">
                        {d.facility.facilityName}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={d.severity} />
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <p className="text-sm text-slate-700">{d.description}</p>
                  <p className="text-xs text-slate-500">
                    Pelapor: {d.reporter.fullName}
                    {d.reporter.registeredUser ? ` (${d.reporter.registeredUser.nimOrNik})` : ""} ·{" "}
                    {new Date(d.reportedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {d.status !== "InProgress" && d.status !== "Fixed" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateDamage(d.reportId, "InProgress")}
                        className="min-h-[44px] px-3.5 rounded-md bg-binus-navy text-white text-xs font-bold hover:bg-binus-navy-dark"
                      >
                        Proses (InProgress)
                      </button>
                    )}
                    {d.status !== "Fixed" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateDamage(d.reportId, "Fixed")}
                        className="min-h-[44px] px-3.5 rounded-md bg-emerald-700 text-white text-xs font-bold"
                      >
                        Tandai Selesai (Fixed)
                      </button>
                    )}
                    {d.severity === "High" && d.facility.status !== "Maintenance" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateDamage(d.reportId, "InProgress", true, false)}
                        className="min-h-[44px] px-3.5 rounded-md bg-amber-100 border border-amber-400 text-amber-950 text-xs font-bold"
                      >
                        Set Lapangan Maintenance (Kritis)
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 4: Audit Log (NFR-3.3) */}
      {!loading && !error && tab === "audit" && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-700">Belum ada catatan audit log.</p>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="p-3 font-bold">Waktu (WIB)</th>
                  <th className="p-3 font-bold">Aktor</th>
                  <th className="p-3 font-bold">Aksi</th>
                  <th className="p-3 font-bold">Entitas</th>
                  <th className="p-3 font-bold">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.map((log) => (
                  <tr key={log.logId}>
                    <td className="p-3 whitespace-nowrap text-slate-500">
                      {new Date(log.timestamp).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta",
                      })}
                    </td>
                    <td className="p-3 text-slate-900">
                      {log.user?.fullName || "System"}{" "}
                      {log.user && <span className="text-slate-500">({log.user.role})</span>}
                      {log.userId && (
                        <span className="block font-mono text-[11px] text-slate-500">{log.userId}</span>
                      )}
                    </td>
                    <td className="p-3 font-mono font-semibold text-binus-navy">{log.action}</td>
                    <td className="p-3 font-mono text-slate-700">
                      {log.entityType}:{log.entityId}
                    </td>
                    <td className="p-3 text-slate-800">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Modal Pembatalan Darurat Admin (UC-8 S-1) */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pembatalan Darurat Admin"
          onClick={() => setCancelTarget(null)}
        >
          <form
            onSubmit={handleAdminCancel}
            className="w-full max-w-md bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-base font-bold text-rose-900">
                Pembatalan Darurat ({cancelTarget.reservationId})
              </h2>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                aria-label="Tutup"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label htmlFor="adm-cancel-reason" className="block text-sm font-semibold text-slate-900 mb-1">
                Alasan Pembatalan (Wajib Dicatat)
              </label>
              <textarea
                id="adm-cancel-reason"
                rows={3}
                required
                minLength={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Pemeliharaan mendadak atau kegiatan resmi kampus."
                className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-4 rounded-md bg-rose-700 text-white text-sm font-bold"
              >
                Batalkan Reservasi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Maintenance dari Tiket Kerusakan High */}
      {maintenancePrompt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Status Maintenance"
          onClick={() => setMaintenancePrompt(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-rose-900">Konfirmasi Maintenance Lapangan</h2>
            <p className="text-sm text-slate-800">{maintenancePrompt.message}</p>
            <div className="max-h-44 overflow-y-auto border border-slate-200 rounded p-2.5 bg-slate-50 text-xs space-y-1">
              {maintenancePrompt.affected.map((a) => (
                <p key={a.reservationId}>
                  {a.userName} ({a.reservationId}) - {a.bookingDate} {a.startTime}
                </p>
              ))}
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setMaintenancePrompt(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = maintenancePrompt;
                  setMaintenancePrompt(null);
                  handleUpdateDamage(p.reportId, p.nextStatus, true, true);
                }}
                className="flex-1 min-h-[44px] px-4 rounded-md bg-rose-700 text-white text-sm font-bold"
              >
                Konfirmasi & Notifikasi Pemesan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
