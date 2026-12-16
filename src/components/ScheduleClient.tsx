"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";
import { CloseIcon } from "@/components/Icons";

interface FacilityOption {
  facilityId: string;
  facilityName: string;
  sportType: string;
  locationArea: string;
  status: string;
}

interface SlotItem {
  startTime: string;
  endTime: string;
  label: string;
  status: "Available" | "Booked" | "Maintenance";
  reason?: string;
  occupiedByFacilityName?: string;
  isPast: boolean;
  ongoingWalkInOnly?: boolean;
  reservedByCurrentUser: boolean;
}

interface AvailabilityPayload {
  facility: FacilityOption;
  date: string;
  dayOfWeek: string;
  maxAdvanceDays: number;
  checkInToleranceMin: number;
  openTime: string;
  closeTime: string;
  dateAllowed: boolean;
  dateError?: string;
  slots: SlotItem[];
}

interface BookingReceipt {
  reservationId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  qrToken: string;
  facility: { facilityName: string; locationArea: string };
}

type SlotView = "available" | "mine" | "booked" | "closed" | "ongoing" | "past";

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

function isoToUtcDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const dayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "UTC" });
const dayNumFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Ikon garis sederhana per cabang olahraga (gaya formal, monokrom). */
function SportIcon({ sport, className = "w-6 h-6" }: { sport: string; className?: string }) {
  const s = sport.toLowerCase();
  const common = {
    className,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    viewBox: "0 0 24 24",
    "aria-hidden": true,
  };
  if (s.includes("badminton")) {
    return (
      <svg {...common}>
        <circle cx="7" cy="17" r="2.5" />
        <path d="M8.8 15.2 17 7M9.5 18.5l9-4.5M5.5 15.5l4.5-9M11 9l4 4M13 6.5l4.5 4.5" />
      </svg>
    );
  }
  if (s.includes("basket")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8" />
      </svg>
    );
  }
  if (s.includes("futsal") || s.includes("soccer") || s.includes("sepak")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="m12 7.5 3.8 2.8-1.5 4.5H9.7l-1.5-4.5L12 7.5ZM12 3v4.5M15.8 10.3l4.6-1.6M14.3 14.8l2.8 3.9M9.7 14.8l-2.8 3.9M8.2 10.3 3.6 8.7" />
      </svg>
    );
  }
  if (s.includes("volley")) {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3c0 5 2 8 7.8 10.5M12 12c-4.5 2.6-6.5 5-6.4 7.4M12 12c4.3-.3 7 .6 8.6 2.4M12 12C8 9.6 5 9.4 3.2 10.4M12 3c2.5 1.4 4 4.4 4.3 8" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M12 5v14M3 12h18" />
    </svg>
  );
}

function getSlotView(slot: SlotItem, dateAllowed: boolean): SlotView {
  if (slot.status === "Maintenance") return "closed";
  if (slot.status === "Booked") return slot.reservedByCurrentUser ? "mine" : "booked";
  if (slot.isPast) return "past";
  if (slot.ongoingWalkInOnly) return "ongoing";
  if (!dateAllowed) return "closed";
  return "available";
}

const VIEW_META: Record<SlotView, { label: string; tile: string; dot: string; text: string }> = {
  available: {
    label: "Tersedia",
    tile: "bg-white border-slate-200 hover:border-binus-navy hover:shadow-md hover:-translate-y-0.5 cursor-pointer",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
  },
  mine: {
    label: "Jadwal Anda",
    tile: "bg-binus-navy border-binus-navy-dark shadow-sm",
    dot: "bg-binus-orange",
    text: "text-white",
  },
  booked: {
    label: "Sudah Dipesan",
    tile: "bg-slate-50 border-slate-200",
    dot: "bg-binus-sport-blue",
    text: "text-sky-800",
  },
  closed: {
    label: "Ditutup",
    tile: "bg-amber-50/60 border-amber-200",
    dot: "bg-amber-500",
    text: "text-amber-800",
  },
  ongoing: {
    label: "Berjalan (Kiosk)",
    tile: "bg-sky-50/60 border-sky-200",
    dot: "bg-sky-500",
    text: "text-sky-800",
  },
  past: {
    label: "Sudah Lewat",
    tile: "bg-slate-100/70 border-slate-200/60",
    dot: "bg-slate-400",
    text: "text-slate-500",
  },
};

const SESSIONS: Array<{ key: string; title: string; range: string; test: (h: number) => boolean }> = [
  { key: "pagi", title: "Pagi", range: "06.00 – 12.00", test: (h) => h < 12 },
  { key: "siang", title: "Siang", range: "12.00 – 15.00", test: (h) => h >= 12 && h < 15 },
  { key: "sore", title: "Sore", range: "15.00 – 19.00", test: (h) => h >= 15 },
];

export function ScheduleClient({
  facilities,
  initialDate,
}: {
  facilities: FacilityOption[];
  initialDate: string;
}) {
  const [selectedFacilityId, setSelectedFacilityId] = useState(
    facilities.find((f) => f.facilityId === "FAC-BADMINTON")?.facilityId ||
      facilities[0]?.facilityId ||
      ""
  );
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [data, setData] = useState<AvailabilityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [confirmSlot, setConfirmSlot] = useState<SlotItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);

  const loadAvailability = useCallback(async () => {
    if (!selectedFacilityId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/availability?facilityId=${encodeURIComponent(selectedFacilityId)}&date=${encodeURIComponent(
          selectedDate
        )}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memuat jadwal ketersediaan.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan saat memuat jadwal.");
    } finally {
      setLoading(false);
    }
  }, [selectedFacilityId, selectedDate]);

  useEffect(() => {
    loadAvailability();
  }, [loadAvailability]);

  useEffect(() => {
    if (!confirmSlot && !receipt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmSlot(null);
        setReceipt(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmSlot, receipt]);

  const maxAdvanceDays = data?.maxAdvanceDays ?? 3;
  const dateOptions = useMemo(
    () => Array.from({ length: maxAdvanceDays + 1 }, (_, i) => addDaysIso(initialDate, i)),
    [initialDate, maxAdvanceDays]
  );

  const selectedFacility = facilities.find((f) => f.facilityId === selectedFacilityId);

  const summary = useMemo(() => {
    const counts: Record<SlotView, number> = {
      available: 0,
      mine: 0,
      booked: 0,
      closed: 0,
      ongoing: 0,
      past: 0,
    };
    data?.slots.forEach((s) => counts[getSlotView(s, data.dateAllowed)]++);
    return counts;
  }, [data]);

  const handleConfirmBooking = async () => {
    if (!confirmSlot) return;
    setSubmitting(true);
    setBookingError(null);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId: selectedFacilityId,
          bookingDate: selectedDate,
          startTime: confirmSlot.startTime,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBookingError(json.error || "Reservasi gagal diproses.");
        await loadAvailability();
        return;
      }
      setConfirmSlot(null);
      setReceipt(json.reservation);
      await loadAvailability();
    } catch {
      setBookingError("Gangguan jaringan saat mengirim reservasi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header halaman */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-binus-orange-dark">
            Reservasi Fasilitas
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900">
            Jadwal &amp; Ketersediaan Lapangan
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
            Jam operasional {data?.openTime ?? "06:00"} – {data?.closeTime ?? "19:00"} WIB, durasi 1 jam per slot, pemesanan maksimal H-{maxAdvanceDays}.
            Sports Hall bersifat multifungsi sehingga setiap slot hanya dapat digunakan oleh satu lapangan.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAvailability}
          disabled={loading}
          className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-md border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-60 self-start sm:self-auto"
        >
          <svg
            className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" />
          </svg>
          Perbarui
        </button>
      </header>

      {/* Langkah 1: Pilih lapangan */}
      <section aria-labelledby="pilih-lapangan">
        <h2 id="pilih-lapangan" className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="inline-flex w-5 h-5 items-center justify-center rounded-full bg-binus-navy text-[11px] font-bold text-white">
            1
          </span>
          Pilih Lapangan
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {facilities.map((fac) => {
            const active = fac.facilityId === selectedFacilityId;
            const maintenance = fac.status === "Maintenance";
            return (
              <button
                key={fac.facilityId}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedFacilityId(fac.facilityId);
                  setBookingError(null);
                }}
                className={`group relative overflow-hidden rounded-lg border text-left transition-all ${
                  active
                    ? "border-binus-navy ring-2 ring-binus-navy/20 shadow-md"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
                }`}
              >
                {/* Area visual — nantinya dapat diganti foto lapangan */}
                <div
                  className={`flex h-20 items-center justify-center transition-colors ${
                    active
                      ? "bg-gradient-to-br from-binus-sport-blue to-binus-navy text-white"
                      : "bg-slate-100/80 text-slate-500 group-hover:text-binus-navy"
                  }`}
                >
                  <SportIcon sport={fac.sportType || fac.facilityName} className="w-9 h-9" />
                </div>
                <div className="bg-white px-3.5 py-3">
                  <p className="text-sm font-bold text-slate-900">{fac.facilityName}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <span
                      className={`inline-block w-1.5 h-1.5 rounded-full ${
                        maintenance ? "bg-amber-500" : "bg-emerald-500"
                      }`}
                    />
                    {maintenance ? "Dalam perawatan" : "Beroperasi"}
                  </p>
                </div>
                {active && <span className="absolute inset-x-0 bottom-0 h-1 bg-binus-orange" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Langkah 2: Pilih tanggal */}
      <section aria-labelledby="pilih-tanggal">
        <h2 id="pilih-tanggal" className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="inline-flex w-5 h-5 items-center justify-center rounded-full bg-binus-navy text-[11px] font-bold text-white">
            2
          </span>
          Pilih Tanggal
        </h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {dateOptions.map((iso, i) => {
            const active = iso === selectedDate;
            const d = isoToUtcDate(iso);
            return (
              <button
                key={iso}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedDate(iso)}
                className={`min-w-[84px] rounded-lg border px-3 py-2.5 text-center transition-colors ${
                  active
                    ? "border-binus-navy bg-binus-navy text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-900 hover:border-binus-navy/40 hover:bg-slate-50"
                }`}
              >
                <span className={`block text-[11px] font-semibold uppercase ${active ? "text-blue-100" : "text-slate-500"}`}>
                  {i === 0 ? "Hari ini" : i === 1 ? "Besok" : dayFmt.format(d)}
                </span>
                <span className="block text-xl font-bold leading-tight">{dayNumFmt.format(d)}</span>
                <span className={`block text-[11px] ${active ? "text-blue-100" : "text-slate-500"}`}>
                  {monthFmt.format(d)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Langkah 3: Pilih jam */}
      <section
        aria-labelledby="pilih-jam"
        className="rounded-xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 id="pilih-jam" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <span className="inline-flex w-5 h-5 items-center justify-center rounded-full bg-binus-navy text-[11px] font-bold text-white">
                3
              </span>
              Pilih Jam Bermain
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              <span className="font-semibold text-slate-900">{selectedFacility?.facilityName}</span>
              {" · "}
              {longFmt.format(isoToUtcDate(selectedDate))}
            </p>
          </div>
          {data && !loading && (
            <div className="flex items-center gap-2 text-sm">
              <span className="rounded-md bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">
                {summary.available} slot tersedia
              </span>
              <span className="text-slate-500">dari {data.slots.length}</span>
            </div>
          )}
        </div>

        <div className="p-5">
          {loading && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5" aria-busy="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
              <p className="font-bold">Gagal memuat jadwal</p>
              <p className="mt-1">{error}</p>
              <button
                type="button"
                onClick={loadAvailability}
                className="mt-3 min-h-[40px] px-4 rounded-md bg-rose-700 text-white font-semibold"
              >
                Muat Ulang
              </button>
            </div>
          )}

          {!loading && !error && data && (
            <div className="space-y-5">
              {!data.dateAllowed && (
                <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
                  {data.dateError} Pilihan slot dinonaktifkan.
                </div>
              )}
              {data.facility.status === "Maintenance" && (
                <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
                  {data.facility.facilityName} sedang dalam perawatan. Seluruh slot tidak dapat dipesan.
                </div>
              )}

              {data.slots.length === 0 ? (
                <p className="text-sm text-slate-600">Belum ada slot operasional untuk jadwal ini.</p>
              ) : (
                SESSIONS.map((session) => {
                  const slots = data.slots.filter((s) => session.test(Number(s.startTime.slice(0, 2))));
                  if (slots.length === 0) return null;
                  return (
                    <div key={session.key}>
                      <div className="mb-2.5 flex items-baseline gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">{session.title}</h3>
                        <span className="text-xs text-slate-500">
                          {slots[0].startTime} – {slots[slots.length - 1].endTime} WIB
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                        {slots.map((slot) => {
                          const view = getSlotView(slot, data.dateAllowed);
                          const meta = VIEW_META[view];
                          const canBook = view === "available";
                          let sub = meta.label;
                          if (view === "booked" && slot.occupiedByFacilityName) {
                            sub = `Dipakai ${slot.occupiedByFacilityName.replace(/ Court$/i, "")}`;
                          } else if (view === "closed" && slot.reason) {
                            sub = slot.reason.replace(/^Acara Kampus\/UKM \(seluruh hall\):\s*/i, "");
                          }
                          const content = (
                            <>
                              <span
                                className={`block text-base font-bold tabular-nums ${
                                  view === "mine" ? "text-white" : view === "past" ? "text-slate-400" : "text-slate-900"
                                }`}
                              >
                                {slot.startTime}
                                <span className={`font-medium ${view === "mine" ? "text-blue-100" : view === "past" ? "text-slate-400" : "text-slate-500"}`}>
                                  {" – "}
                                  {slot.endTime}
                                </span>
                              </span>
                              <span className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${meta.text}`}>
                                <span className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full ${meta.dot}`} />
                                <span className="truncate">{sub}</span>
                              </span>
                            </>
                          );
                          return canBook ? (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() => {
                                setBookingError(null);
                                setConfirmSlot(slot);
                              }}
                              aria-label={`Pesan slot ${slot.label}`}
                              className={`rounded-lg border px-3.5 py-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-binus-orange ${meta.tile}`}
                            >
                              {content}
                            </button>
                          ) : (
                            <div
                              key={slot.startTime}
                              title={slot.reason}
                              aria-label={`${slot.label}: ${slot.reason ?? meta.label}`}
                              className={`rounded-lg border px-3.5 py-3 ${meta.tile}`}
                            >
                              {content}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs text-slate-600 rounded-b-xl">
          {(["available", "mine", "booked", "closed", "ongoing", "past"] as SlotView[]).map((v) => (
            <span key={v} className="inline-flex items-center gap-1.5">
              <span className={`inline-block w-2 h-2 rounded-full ${VIEW_META[v].dot}`} />
              {VIEW_META[v].label}
            </span>
          ))}
          <span className="ml-auto hidden text-slate-500 md:inline">
            Klik slot berstatus Tersedia untuk melakukan reservasi.
          </span>
        </div>
      </section>

      {/* Modal Konfirmasi Reservasi (UC-3) */}
      {confirmSlot && data && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Reservasi Lapangan"
          onClick={() => !submitting && setConfirmSlot(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 text-slate-900">
              <div className="flex items-center gap-3">
                <span className="inline-flex w-9 h-9 items-center justify-center rounded-lg bg-binus-navy-soft text-binus-navy shrink-0">
                  <SportIcon sport={data.facility.sportType || data.facility.facilityName} className="w-5 h-5" />
                </span>
                <h2 className="text-lg font-bold text-slate-900">Konfirmasi Reservasi</h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSlot(null)}
                aria-label="Tutup dialog"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {[
                  ["Lapangan", data.facility.facilityName],
                  ["Lokasi", data.facility.locationArea],
                  ["Tanggal", longFmt.format(isoToUtcDate(data.date))],
                  ["Jam Bermain", confirmSlot.label],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="text-right font-semibold text-slate-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Wajib check-in di kiosk GOR paling lambat {data.checkInToleranceMin} menit setelah jam mulai.
              </p>

              {bookingError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 font-medium"
                >
                  {bookingError}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmSlot(null)}
                  className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmBooking}
                  className="flex-1 min-h-[44px] px-4 rounded-md bg-binus-orange text-slate-900 text-sm font-bold hover:bg-amber-400 transition-colors disabled:opacity-60"
                >
                  {submitting ? "Mengunci Slot..." : "Konfirmasi Reservasi"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Bukti Booking & Digital QR Code (UC-3 NF 7) */}
      {receipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Bukti Reservasi dan Digital QR Code"
          onClick={() => setReceipt(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-5 sm:p-6 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-left">
              <div>
                <h2 className="text-lg font-bold text-emerald-900">Reservasi Berhasil</h2>
                <p className="text-xs text-slate-500">
                  Konfirmasi dan pengingat dikirim ke Email/WhatsApp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                aria-label="Tutup bukti booking"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center py-2">
              <QrCodeDisplay value={receipt.qrToken} />
            </div>

            <div className="rounded-md bg-slate-50 border border-slate-200 p-3.5 text-left text-sm space-y-1">
              <p>
                <span className="font-semibold">Booking ID:</span>{" "}
                <code className="font-mono font-bold">{receipt.reservationId}</code>
              </p>
              <p>
                <span className="font-semibold">Lapangan:</span> {receipt.facility.facilityName}
              </p>
              <p>
                <span className="font-semibold">Jadwal:</span> {receipt.bookingDate} pukul{" "}
                {receipt.startTime} - {receipt.endTime} WIB
              </p>
              <p>
                <span className="font-semibold">Status:</span>{" "}
                <StatusBadge status={receipt.status} />
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Link
                href="/my-bookings"
                className="flex-1 min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold inline-flex items-center justify-center hover:bg-binus-navy-dark"
              >
                Lihat di My Bookings
              </Link>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
