"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";
import { CloseIcon } from "@/components/Icons";

interface BookingItem {
  reservationId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  qrToken: string;
  cancelReason: string | null;
  facility: {
    facilityId: string;
    facilityName: string;
    sportType: string;
    locationArea: string;
  };
  checkInRecord: {
    checkInTime: string;
    method: string;
    kioskTerminalId: string;
  } | null;
  openMatch: {
    matchId: string;
    title: string;
    currentPlayers: number;
    maxPlayers: number;
    status: string;
  } | null;
  equipmentLoans: Array<{
    loanId: string;
    itemName: string;
    quantity: number;
    status: string;
  }>;
}

export function MyBookingsClient() {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [qrTarget, setQrTarget] = useState<BookingItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingItem | null>(null);
  const [matchTarget, setMatchTarget] = useState<BookingItem | null>(null);
  const [matchTitle, setMatchTitle] = useState("");
  const [matchMaxPlayers, setMatchMaxPlayers] = useState(2);
  const [matchModalError, setMatchModalError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/reservations?status=${encodeURIComponent(statusFilter)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat booking.");
      setBookings(data.reservations ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    if (!qrTarget && !cancelTarget && !matchTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQrTarget(null);
        setCancelTarget(null);
        setMatchTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [qrTarget, cancelTarget, matchTarget]);

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setBusyId(cancelTarget.reservationId);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/reservations/${cancelTarget.reservationId}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg({ type: "err", text: data.error || "Pembatalan gagal." });
        setCancelTarget(null);
        return;
      }
      setActionMsg({
        type: "ok",
        text: `Reservasi ${cancelTarget.reservationId} berhasil dibatalkan dan slot dikembalikan ke Available.`,
      });
      setCancelTarget(null);
      await loadBookings();
    } catch {
      setActionMsg({ type: "err", text: "Gangguan jaringan saat membatalkan reservasi." });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateOpenMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchTarget) return;
    setBusyId(matchTarget.reservationId);
    setActionMsg(null);
    setMatchModalError(null);
    try {
      const res = await fetch("/api/open-matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId: matchTarget.reservationId,
          title: matchTitle,
          maxPlayers: matchMaxPlayers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMatchModalError(data.error || "Gagal membuka Open Match.");
        return;
      }
      setActionMsg({
        type: "ok",
        text: `Lobi Open Match "${data.openMatch.title}" berhasil dibuat.`,
      });
      setMatchTarget(null);
      setMatchTitle("");
      setMatchModalError(null);
      await loadBookings();
    } catch {
      setMatchModalError("Gangguan jaringan saat membuat Open Match.");
    } finally {
      setBusyId(null);
    }
  };

  const activeBookings = bookings.filter(
    (b) => b.status === "Confirmed" || b.status === "CheckedIn" || b.status === "PendingValidation"
  );
  const pastBookings = bookings.filter(
    (b) => b.status === "Completed" || b.status === "Cancelled" || b.status === "AutoCancelled"
  );

  const renderBookingCard = (item: BookingItem) => (
    <article
      key={item.reservationId}
      className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-mono text-slate-500">{item.reservationId}</p>
          <h3 className="text-base font-bold text-slate-900">
            {item.facility.facilityName}
          </h3>
          <p className="text-sm text-slate-500 mt-0.5">
            {item.bookingDate} | {item.startTime} - {item.endTime} WIB
          </p>
        </div>
        <StatusBadge status={item.status} />
      </div>

      {item.cancelReason && (
        <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded p-2">
          Alasan pembatalan: {item.cancelReason}
        </p>
      )}

      {item.checkInRecord && (
        <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded p-2">
          Check-In tercatat via {item.checkInRecord.method} ({item.checkInRecord.kioskTerminalId})
        </p>
      )}

      {item.equipmentLoans.length > 0 && (
        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-2.5 space-y-1">
          <p className="font-semibold text-slate-900">Peminjaman Alat Terkait:</p>
          {item.equipmentLoans.map((l) => (
            <div key={l.loanId} className="flex items-center justify-between gap-2">
              <span>
                {l.quantity}x {l.itemName}
              </span>
              <StatusBadge status={l.status} />
            </div>
          ))}
        </div>
      )}

      {item.openMatch && (
        <div className="text-xs bg-binus-navy-soft border border-binus-navy/20 rounded p-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-binus-navy-dark">Open Match:</span>{" "}
            {item.openMatch.title} ({item.openMatch.currentPlayers}/{item.openMatch.maxPlayers} pemain tambahan)
          </div>
          <StatusBadge status={item.openMatch.status} />
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {(item.status === "Confirmed" || item.status === "CheckedIn") && (
          <button
            type="button"
            onClick={() => setQrTarget(item)}
            className="min-h-[44px] px-3.5 rounded-md border border-slate-300 bg-white text-xs font-bold text-binus-navy hover:bg-slate-50"
          >
            Tampilkan QR Code
          </button>
        )}

        {item.status === "Confirmed" && !item.openMatch && (
          <button
            type="button"
            onClick={() => {
              setMatchTarget(item);
              setMatchTitle(`Main ${item.facility.sportType} Bersama`);
              setMatchMaxPlayers(2);
              setMatchModalError(null);
            }}
            className="min-h-[44px] px-3.5 rounded-md bg-binus-navy text-white text-xs font-bold hover:bg-binus-navy-dark"
          >
            Buka Open Match
          </button>
        )}

        {item.status === "Confirmed" && (
          <button
            type="button"
            onClick={() => setCancelTarget(item)}
            className="min-h-[44px] px-3.5 rounded-md border border-rose-300 bg-rose-50 text-rose-900 text-xs font-bold hover:bg-rose-100"
          >
            Batalkan Reservasi
          </button>
        )}
      </div>
    </article>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Bookings / Riwayat Pemesanan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Pantau jadwal aktif, buka Digital QR Code untuk check-in, batalkan sebelum jam main, atau buat lobi Open Match.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="booking-status-filter" className="text-xs font-semibold text-slate-700">
            Filter Status:
          </label>
          <select
            id="booking-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
          >
            <option value="ALL">Semua Status</option>
            <option value="Confirmed">Confirmed</option>
            <option value="CheckedIn">CheckedIn</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
            <option value="AutoCancelled">AutoCancelled</option>
          </select>
        </div>
      </div>

      {actionMsg && (
        <div
          role="alert"
          className={`rounded-lg border p-4 text-sm font-semibold ${
            actionMsg.type === "ok"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Memuat daftar pemesanan Anda...
        </div>
      )}

      {!loading && error && (
        <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={loadBookings}
            className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!loading && !error && bookings.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <p className="text-sm text-slate-700">
            Belum ada riwayat pemesanan{statusFilter !== "ALL" ? ` dengan status ${statusFilter}` : ""}.
          </p>
          <Link
            href="/schedule"
            className="min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold inline-flex items-center"
          >
            Buka Jadwal Lapangan
          </Link>
        </div>
      )}

      {!loading && !error && bookings.length > 0 && (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Jadwal Aktif ({activeBookings.length})
            </h2>
            {activeBookings.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada jadwal aktif pada filter ini.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeBookings.map(renderBookingCard)}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Riwayat Sebelumnya ({pastBookings.length})
            </h2>
            {pastBookings.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada riwayat sebelumnya pada filter ini.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pastBookings.map(renderBookingCard)}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal QR Code */}
      {qrTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Digital QR Code Reservasi"
          onClick={() => setQrTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-lg border border-slate-200 p-5 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-left">
              <h2 className="text-base font-bold text-slate-900">
                Digital QR Code Check-In
              </h2>
              <button
                type="button"
                onClick={() => setQrTarget(null)}
                aria-label="Tutup QR"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <QrCodeDisplay value={qrTarget.qrToken} />
            <p className="text-xs text-slate-700">
              {qrTarget.facility.facilityName} | {qrTarget.bookingDate} ({qrTarget.startTime} -{" "}
              {qrTarget.endTime} WIB)
            </p>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Pembatalan (UC-5) */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Pembatalan Reservasi"
          onClick={() => setCancelTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-rose-900">Batalkan Reservasi?</h2>
            <p className="text-sm text-slate-700">
              Anda akan membatalkan reservasi{" "}
              <span className="font-mono font-semibold">{cancelTarget.reservationId}</span> untuk{" "}
              <span className="font-semibold">{cancelTarget.facility.facilityName}</span> pada{" "}
              {cancelTarget.bookingDate} ({cancelTarget.startTime} - {cancelTarget.endTime} WIB).
              Slot akan langsung dilepas ke publik{cancelTarget.openMatch ? " dan lobi Open Match terkait akan ditutup" : ""}.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={busyId === cancelTarget.reservationId}
                onClick={handleCancelConfirm}
                className="flex-1 min-h-[44px] px-4 rounded-md bg-rose-700 text-white text-sm font-bold hover:bg-rose-800"
              >
                {busyId === cancelTarget.reservationId ? "Memproses..." : "Ya, Batalkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Open Match (UC-11 S-1) */}
      {matchTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Buat Lobi Open Match"
          onClick={() => setMatchTarget(null)}
        >
          <form
            onSubmit={handleCreateOpenMatch}
            className="w-full max-w-md bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-lg font-bold text-slate-900">Buka Lobi Open Match</h2>
              <button
                type="button"
                onClick={() => setMatchTarget(null)}
                aria-label="Tutup form Open Match"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Jadwal: {matchTarget.facility.facilityName} | {matchTarget.bookingDate}{" "}
              {matchTarget.startTime} - {matchTarget.endTime} WIB
            </p>

            <div>
              <label htmlFor="om-title" className="block text-sm font-semibold text-slate-900 mb-1">
                Judul Sesi
              </label>
              <input
                id="om-title"
                type="text"
                required
                minLength={3}
                value={matchTitle}
                onChange={(e) => setMatchTitle(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="om-max" className="block text-sm font-semibold text-slate-900 mb-1">
                Jumlah Pemain Tambahan yang Dicari (Host tidak dihitung)
              </label>
              <input
                id="om-max"
                type="number"
                min={1}
                max={20}
                required
                value={matchMaxPlayers}
                onChange={(e) => setMatchMaxPlayers(Math.max(1, Number(e.target.value) || 1))}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>

            {matchModalError && (
              <div
                role="alert"
                className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 font-medium"
              >
                {matchModalError}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setMatchTarget(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === matchTarget.reservationId}
                className="flex-1 min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold"
              >
                {busyId === matchTarget.reservationId ? "Menyimpan..." : "Terbitkan Lobi"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
