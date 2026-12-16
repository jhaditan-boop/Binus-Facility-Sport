"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { QrMatrixIcon, TicketCardIcon } from "@/components/Icons";
import { StatusBadge } from "@/components/StatusBadge";

interface KioskIdentifiedData {
  user: {
    userId: string;
    fullName: string;
    role: string;
    binusianCardId: string;
  };
  activeReservations: Array<{
    reservationId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
    status: string;
    qrToken: string;
    facility: { facilityName: string; sportType: string };
  }>;
  borrowedLoans: Array<{
    loanId: string;
    itemName: string;
    quantity: number;
    borrowedAt: string;
    reservation: { facility: { facilityName: string } };
  }>;
  currentSlot: { startTime: string; endTime: string; label: string } | null;
  operatingHours?: { openTime: string; closeTime: string };
  walkInFacilities: Array<{
    facilityId: string;
    facilityName: string;
    sportType: string;
    locationArea?: string;
  }>;
}

interface EquipmentStockItem {
  itemId: string;
  itemName: string;
  category: string;
  totalStock: number;
  availableStock: number;
}

const QUICK_CARDS = [
  { label: "Student (Alvis)", cardId: "BNS-CARD-1001" },
  { label: "Student (Joe)", cardId: "BNS-CARD-1002" },
  { label: "Student (Rifa)", cardId: "BNS-CARD-1004" },
  { label: "Staff (Budi)", cardId: "BNS-CARD-3001" },
  { label: "Non-Aktif (Tolak)", cardId: "BNS-CARD-9999" },
];

export default function KioskPage() {
  const [tab, setTab] = useState<"checkin" | "equipment">("checkin");
  const [scanMode, setScanMode] = useState<"card" | "qr">("card");
  const [inputCode, setInputCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [identified, setIdentified] = useState<KioskIdentifiedData | null>(null);
  const [noActiveResState, setNoActiveResState] = useState<{
    message: string;
    binusianCardId: string;
    currentSlot: { startTime: string; endTime: string; label: string } | null;
    operatingHours?: { openTime: string; closeTime: string };
    walkInFacilities: Array<{ facilityId: string; facilityName: string; sportType: string }>;
    walkInUnavailableReason?: string | null;
  } | null>(null);

  const [equipmentList, setEquipmentList] = useState<EquipmentStockItem[]>([]);
  const [equipmentLoading, setEquipmentLoading] = useState(true);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState("");
  const [borrowQty, setBorrowQty] = useState(1);
  const [outOfStockAlternatives, setOutOfStockAlternatives] = useState<
    Array<{ itemId: string; itemName: string; availableStock: number }>
  >([]);

  const loadEquipment = async () => {
    setEquipmentLoading(true);
    try {
      const res = await fetch("/api/equipment", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: EquipmentStockItem[] = data.items ?? [];
        setEquipmentList(list);
        if (list.length > 0 && !selectedEquipmentId) {
          setSelectedEquipmentId(list[0].itemId);
        }
      }
    } finally {
      setEquipmentLoading(false);
    }
  };

  useEffect(() => {
    loadEquipment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetMessages = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setNoActiveResState(null);
    setOutOfStockAlternatives([]);
  };

  const handleResetSession = () => {
    setInputCode("");
    setIdentified(null);
    resetMessages();
  };

  // Auto-reset sesi kiosk publik setelah 90 detik tanpa aktivitas (privasi civitas)
  useEffect(() => {
    if (!identified && !noActiveResState && !successMsg) return;
    const timer = window.setTimeout(() => {
      setInputCode("");
      setIdentified(null);
      setErrorMsg(null);
      setSuccessMsg(null);
      setNoActiveResState(null);
      setOutOfStockAlternatives([]);
    }, 90_000);
    return () => window.clearTimeout(timer);
  }, [identified, noActiveResState, successMsg]);

  const handleIdentify = async (codeOverride?: string, preserveBanner = false) => {
    const code = (codeOverride ?? inputCode).trim();
    if (!code) {
      setErrorMsg("Tempelkan Binusian Card atau masukkan kode QR terlebih dahulu.");
      return;
    }
    if (!preserveBanner) {
      resetMessages();
    }
    setLoading(true);
    try {
      const payload =
        scanMode === "qr" || code.toUpperCase().startsWith("QR-")
          ? { qrToken: code }
          : { binusianCardId: code };

      const res = await fetch("/api/kiosk/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setIdentified(null);
        if (!preserveBanner) setErrorMsg(data.error || "Identifikasi kartu/QR gagal.");
        return;
      }
      setIdentified(data);
    } catch {
      if (!preserveBanner) setErrorMsg("Gagal terhubung ke server kiosk.");
    } finally {
      setLoading(false);
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inputCode.trim();
    if (!code) {
      setErrorMsg("Masukkan ID Binusian Card atau Digital QR Code.");
      return;
    }
    resetMessages();
    setLoading(true);
    try {
      const isQr = scanMode === "qr" || code.toUpperCase().startsWith("QR-");
      const res = await fetch("/api/kiosk/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isQr ? { qrToken: code } : { binusianCardId: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Check-In gagal.");
        return;
      }

      if (data.status === "NO_ACTIVE_RESERVATION") {
        setNoActiveResState({
          message: data.message,
          binusianCardId: data.user?.binusianCardId || code,
          currentSlot: data.currentSlot,
          operatingHours: data.operatingHours,
          walkInFacilities: data.walkInFacilities ?? [],
          walkInUnavailableReason: data.walkInUnavailableReason ?? null,
        });
        return;
      }

      setSuccessMsg(data.message || "Check-In Berhasil.");
      await handleIdentify(code, true);
    } catch {
      setErrorMsg("Terjadi kesalahan saat memproses Check-In.");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickWalkIn = async (facilityId: string) => {
    if (!noActiveResState) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/kiosk/walk-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          binusianCardId: noActiveResState.binusianCardId,
          facilityId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal memproses Quick Walk-In Booking.");
        return;
      }
      setNoActiveResState(null);
      setSuccessMsg(data.message);
      await handleIdentify(noActiveResState.binusianCardId, true);
    } catch {
      setErrorMsg("Gagal terhubung ke server kiosk.");
    } finally {
      setLoading(false);
    }
  };

  const handleBorrowEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inputCode.trim();
    if (!code) {
      setErrorMsg("Tap Binusian Card atau pindai QR Code terlebih dahulu.");
      return;
    }
    resetMessages();
    setLoading(true);
    try {
      const isQr = scanMode === "qr" || code.toUpperCase().startsWith("QR-");
      const res = await fetch("/api/kiosk/equipment/borrow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isQr ? { qrToken: code } : { binusianCardId: code }),
          equipmentItemId: selectedEquipmentId,
          quantity: borrowQty,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Peminjaman alat ditolak.");
        if (data.alternatives) {
          setOutOfStockAlternatives(data.alternatives);
        }
        return;
      }
      setSuccessMsg(
        `Berhasil meminjam ${data.loan.quantity}x ${data.loan.itemName} (${data.loan.loanId}).`
      );
      await Promise.all([loadEquipment(), handleIdentify(code, true)]);
    } catch {
      setErrorMsg("Terjadi kesalahan saat meminjam alat.");
    } finally {
      setLoading(false);
    }
  };

  const handleReturnEquipment = async (loanId: string) => {
    const code = inputCode.trim() || identified?.user.binusianCardId || "";
    if (!code) {
      setErrorMsg("Tap ulang Binusian Card atau QR Code untuk pengembalian.");
      return;
    }
    resetMessages();
    setLoading(true);
    try {
      const isQr = scanMode === "qr" || code.toUpperCase().startsWith("QR-");
      const res = await fetch("/api/kiosk/equipment/return", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isQr ? { qrToken: code } : { binusianCardId: code }),
          loanId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Pengembalian alat gagal.");
        return;
      }
      setSuccessMsg(
        `Pengembalian ${data.loan.quantity}x ${data.loan.itemName} berhasil dicatat. Stok telah dipulihkan.`
      );
      await Promise.all([loadEquipment(), handleIdentify(code, true)]);
    } catch {
      setErrorMsg("Terjadi kesalahan saat mengembalikan alat.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <header className="bg-white text-slate-900 border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/images/images.png"
              alt="Logo BINUS University"
              width={48}
              height={32}
              className="h-8 w-auto object-contain shrink-0"
            />
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Kiosk Sports Hall BINUS @Malang
              </h1>
              <p className="text-xs text-slate-500">
                Terminal Check-In Kehadiran dan Peminjaman Alat Olahraga (RFID/NFC & QR)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(identified || inputCode || successMsg || noActiveResState) && (
              <button
                type="button"
                onClick={handleResetSession}
                className="min-h-[48px] px-4 rounded-md border border-rose-200 bg-rose-50 text-rose-800 text-sm font-semibold hover:bg-rose-100 transition-colors"
              >
                Selesai / Reset Sesi
              </button>
            )}
            <Link
              href="/login"
              className="min-h-[48px] px-4 rounded-md border border-slate-200 bg-surface text-slate-700 text-sm font-semibold inline-flex items-center hover:bg-slate-100 hover:text-slate-900 transition-colors"
            >
              Ke Portal Web
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Pilihan Tab Besar Kiosk (Touch-Friendly >= 56px) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="tablist" aria-label="Layanan Kiosk">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "checkin"}
            onClick={() => {
              setTab("checkin");
              resetMessages();
            }}
            className={`min-h-[60px] px-5 rounded-lg border-2 text-base font-bold flex items-center justify-center gap-3 ${
              tab === "checkin"
                ? "bg-binus-navy text-white border-binus-navy-dark"
                : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            <TicketCardIcon className="w-6 h-6" />
            <span>1. Check-In Kehadiran</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "equipment"}
            onClick={() => {
              setTab("equipment");
              resetMessages();
            }}
            className={`min-h-[60px] px-5 rounded-lg border-2 text-base font-bold flex items-center justify-center gap-3 ${
              tab === "equipment"
                ? "bg-binus-navy text-white border-binus-navy-dark"
                : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            <QrMatrixIcon className="w-6 h-6" />
            <span>2. Pinjam & Kembalikan Alat</span>
          </button>
        </div>

        {/* Panel Input Tap Kartu / Scan QR */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Pindai Identitas Civitas
              </h2>
              <p className="text-sm text-slate-500">
                Tempelkan Binusian Card pada RFID/NFC Reader atau masukkan Digital QR Token dari My Bookings.
              </p>
            </div>
            <div className="inline-flex rounded-md border border-slate-300 p-1 bg-slate-50">
              <button
                type="button"
                onClick={() => setScanMode("card")}
                className={`min-h-[44px] px-4 rounded text-sm font-semibold ${
                  scanMode === "card"
                    ? "bg-binus-navy text-white"
                    : "text-slate-700 hover:bg-white"
                }`}
              >
                Binusian Card
              </button>
              <button
                type="button"
                onClick={() => setScanMode("qr")}
                className={`min-h-[44px] px-4 rounded text-sm font-semibold ${
                  scanMode === "qr"
                    ? "bg-binus-navy text-white"
                    : "text-slate-700 hover:bg-white"
                }`}
              >
                Digital QR Code
              </button>
            </div>
          </div>

          <form
            onSubmit={tab === "checkin" ? handleCheckIn : (e) => { e.preventDefault(); handleIdentify(); }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="kiosk-code-input"
                className="block text-sm font-bold text-slate-900 mb-2"
              >
                {scanMode === "card" ? "ID Binusian Card (Ketik atau Tempel)" : "Digital QR Token"}
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="kiosk-code-input"
                  type="text"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value)}
                  placeholder={
                    scanMode === "card" ? "Contoh: BNS-CARD-1001" : "Contoh: QR-BNS-0001-BADMINTON"
                  }
                  className="flex-1 min-h-[56px] px-4 rounded-lg border-2 border-slate-300 text-base font-mono text-slate-900 bg-white"
                />
                {tab === "checkin" ? (
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[56px] px-6 rounded-lg bg-binus-orange text-slate-900 text-base font-bold hover:bg-amber-400 transition-colors disabled:opacity-60"
                  >
                    {loading ? "Memproses..." : "Tap & Check-In Sekarang"}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[56px] px-6 rounded-lg bg-binus-navy text-white text-base font-bold hover:bg-binus-navy-dark disabled:opacity-60"
                  >
                    {loading ? "Membaca..." : "Baca Kartu / QR"}
                  </button>
                )}
              </div>
            </div>

            {/* Tombol simulasi kartu contoh agar mudah diuji di tablet/desktop */}
            <div className="pt-1">
              <p className="text-xs font-semibold text-slate-500 mb-2">
                Simulasi Tap Kartu Cepat (Demo):
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_CARDS.map((c) => (
                  <button
                    key={c.cardId}
                    type="button"
                    onClick={() => {
                      setScanMode("card");
                      setInputCode(c.cardId);
                      handleIdentify(c.cardId);
                    }}
                    className="min-h-[44px] px-3.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800"
                  >
                    {c.label} ({c.cardId})
                  </button>
                ))}
              </div>
            </div>
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border-2 border-rose-300 bg-rose-50 p-4 text-base font-semibold text-rose-900"
            >
              <p>{errorMsg}</p>
              {outOfStockAlternatives.length > 0 && (
                <div className="mt-3 text-sm font-normal text-slate-800">
                  <p className="font-semibold">Alternatif alat yang masih tersedia:</p>
                  <ul className="list-disc pl-5 mt-1">
                    {outOfStockAlternatives.map((alt) => (
                      <li key={alt.itemId}>
                        {alt.itemName} (stok tersedia: {alt.availableStock})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-lg border-2 border-emerald-400 bg-emerald-50 p-4 text-base sm:text-lg font-bold text-emerald-900"
            >
              {successMsg}
            </div>
          )}

          {/* UC-4 AF 3a: Quick Walk-In Booking bila tidak ada reservasi aktif */}
          {noActiveResState && (
            <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-5 space-y-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-amber-950">
                  {noActiveResState.message}
                </h3>
                <p className="text-sm text-amber-900 mt-1">
                  {noActiveResState.currentSlot
                    ? `Slot jam berjalan (${noActiveResState.currentSlot.label}): Anda dapat melakukan Quick Walk-In Booking langsung (otomatis Check-In).`
                    : `Saat ini di luar jam operasional Sports Hall (${noActiveResState.operatingHours?.openTime ?? "06:00"} - ${noActiveResState.operatingHours?.closeTime ?? "19:00"} WIB).`}
                </p>
              </div>

              {noActiveResState.currentSlot && noActiveResState.walkInFacilities.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {noActiveResState.walkInFacilities.map((fac) => (
                    <button
                      key={fac.facilityId}
                      type="button"
                      disabled={loading}
                      onClick={() => handleQuickWalkIn(fac.facilityId)}
                      className="min-h-[60px] px-4 py-3 rounded-lg bg-binus-navy text-white text-left hover:bg-binus-navy-dark flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="block text-base font-bold">{fac.facilityName}</span>
                        <span className="block text-xs text-slate-200">
                          Walk-In Slot {noActiveResState.currentSlot?.label}
                        </span>
                      </div>
                      <span className="px-3 py-1 rounded bg-binus-orange text-slate-900 text-xs font-bold">
                        Pilih & Check-In
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                noActiveResState.currentSlot && (
                  <p className="text-sm font-semibold text-amber-950">
                    {noActiveResState.walkInUnavailableReason ||
                      "Semua lapangan sudah terpakai atau dalam Maintenance pada slot ini."}
                  </p>
                )
              )}
            </div>
          )}
        </section>

        {/* Informasi Kartu Teridentifikasi & Layanan Alat (UC-10) */}
        {identified && (
          <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">Pemegang Kartu Terverifikasi</p>
                <h2 className="text-lg font-bold text-slate-900">
                  {identified.user.fullName} ({identified.user.role})
                </h2>
              </div>
              <code className="font-mono text-sm px-3 py-1 rounded bg-slate-100 text-slate-900">
                {identified.user.binusianCardId}
              </code>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2">
                Reservasi Aktif Hari Ini
              </h3>
              {identified.activeReservations.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Belum ada reservasi aktif hari ini atas nama Anda.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {identified.activeReservations.map((r) => (
                    <div
                      key={r.reservationId}
                      className="rounded-md border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-sm text-slate-900">
                          {r.facility.facilityName}
                        </p>
                        <p className="text-xs text-slate-700">
                          {r.bookingDate} | {r.startTime} - {r.endTime} WIB
                        </p>
                        <p className="text-[11px] font-mono text-slate-600 mt-0.5">
                          {r.reservationId}
                        </p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Panel Peminjaman & Pengembalian Alat (UC-10) */}
        {tab === "equipment" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Pinjam Alat Olahraga
              </h2>

              {equipmentLoading ? (
                <p className="text-sm text-slate-500">Memuat daftar stok alat...</p>
              ) : equipmentList.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada data peralatan olahraga.</p>
              ) : (
                <form onSubmit={handleBorrowEquipment} className="space-y-4">
                  <div className="space-y-2">
                    <span className="block text-sm font-semibold text-slate-900">
                      Pilih Jenis Peralatan
                    </span>
                    <div className="grid grid-cols-1 gap-2">
                      {equipmentList.map((item) => {
                        const out = item.availableStock <= 0;
                        const selected = selectedEquipmentId === item.itemId;
                        return (
                          <button
                            key={item.itemId}
                            type="button"
                            onClick={() => setSelectedEquipmentId(item.itemId)}
                            className={`min-h-[56px] px-4 py-2.5 rounded-lg border-2 text-left flex items-center justify-between gap-3 ${
                              selected
                                ? "border-binus-navy bg-binus-navy-soft"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div>
                              <span className="block text-sm font-bold text-slate-900">
                                {item.itemName}
                              </span>
                              <span className="block text-xs text-slate-500">
                                Kategori: {item.category}
                              </span>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded text-xs font-bold ${
                                out
                                  ? "bg-rose-100 text-rose-900"
                                  : "bg-emerald-100 text-emerald-900"
                              }`}
                            >
                              {out ? "Stok Habis" : `Tersedia: ${item.availableStock}/${item.totalStock}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="borrow-qty"
                      className="block text-sm font-semibold text-slate-900 mb-1.5"
                    >
                      Jumlah Pinjam
                    </label>
                    <input
                      id="borrow-qty"
                      type="number"
                      min={1}
                      max={5}
                      value={borrowQty}
                      onChange={(e) => setBorrowQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-32 min-h-[48px] px-3 rounded-md border border-slate-300 text-base text-slate-900"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !selectedEquipmentId}
                    className="w-full min-h-[56px] rounded-lg bg-binus-orange text-slate-900 text-base font-bold hover:bg-amber-400 transition-colors disabled:opacity-60"
                  >
                    {loading ? "Memproses..." : "Catat Peminjaman (Borrowed)"}
                  </button>
                </form>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Pengembalian Alat Aktif
              </h2>

              {!identified ? (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  Tempelkan Binusian Card atau masukkan QR Code lalu tekan &quot;Baca Kartu / QR&quot; untuk melihat daftar pinjaman yang belum dikembalikan.
                </div>
              ) : identified.borrowedLoans.length === 0 ? (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  Tidak ada pinjaman alat berstatus Borrowed atas nama {identified.user.fullName}.
                </div>
              ) : (
                <div className="space-y-3">
                  {identified.borrowedLoans.map((loan) => (
                    <div
                      key={loan.loanId}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-base font-bold text-slate-900">
                          {loan.quantity}x {loan.itemName}
                        </p>
                        <p className="text-xs text-slate-700">
                          Lapangan: {loan.reservation.facility.facilityName}
                        </p>
                        <p className="text-xs text-slate-600 font-mono mt-0.5">{loan.loanId}</p>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleReturnEquipment(loan.loanId)}
                        className="min-h-[52px] px-5 rounded-lg bg-binus-navy text-white text-sm font-bold hover:bg-binus-navy-dark"
                      >
                        Tap Ulang & Kembalikan
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
