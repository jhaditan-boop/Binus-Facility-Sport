"use client";

import React, { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { CloseIcon } from "@/components/Icons";

interface FacilityRow {
  facilityId: string;
  facilityName: string;
  sportType: string;
  locationArea: string;
  status: "Active" | "Maintenance";
  schedules: Array<{
    openTime: string;
    closeTime: string;
    slotDurationMin: number;
    maxAdvanceDays: number;
    checkInToleranceMin: number;
  }>;
}

interface ScheduleBlockRow {
  blockId: string;
  facilityId: string;
  blockDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  facility: { facilityName: string };
}

interface EquipmentRow {
  itemId: string;
  itemName: string;
  category: "Ball" | "Shuttle" | "Net";
  totalStock: number;
  availableStock: number;
}

interface AffectedReservation {
  reservationId: string;
  facilityName?: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  userName: string;
}

export function AdminFacilitiesClient() {
  const [tab, setTab] = useState<"facilities" | "schedules" | "equipment">("facilities");
  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  const [blocks, setBlocks] = useState<ScheduleBlockRow[]>([]);
  const [equipment, setEquipment] = useState<EquipmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // S-1: Tambah & Ubah data lapangan
  const [newFacName, setNewFacName] = useState("");
  const [newFacType, setNewFacType] = useState<"Basketball" | "Futsal" | "Volleyball" | "Badminton">("Badminton");
  const [newFacLoc, setNewFacLoc] = useState("");
  const [editFacTarget, setEditFacTarget] = useState<FacilityRow | null>(null);
  const [editFacName, setEditFacName] = useState("");
  const [editFacLoc, setEditFacLoc] = useState("");

  // S-2: Jadwal operasional & Blokir acara
  const [schedFacId, setSchedFacId] = useState("ALL");
  const [openTime, setOpenTime] = useState("06:00");
  const [closeTime, setCloseTime] = useState("19:00");
  const [maxAdvanceDays, setMaxAdvanceDays] = useState(3);
  const [checkInToleranceMin, setCheckInToleranceMin] = useState(15);

  const [blockFacId, setBlockFacId] = useState("");
  const [blockDate, setBlockDate] = useState("");
  const [blockStart, setBlockStart] = useState("08:00");
  const [blockEnd, setBlockEnd] = useState("10:00");
  const [blockReason, setBlockReason] = useState("");

  // S-3: Tambah / update alat
  const [eqName, setEqName] = useState("");
  const [eqCat, setEqCat] = useState<"Ball" | "Shuttle" | "Net">("Ball");
  const [eqStock, setEqStock] = useState(5);

  // Modal konfirmasi AF 4a (Maintenance atau Blokir Slot mengenai reservasi Confirmed)
  const [confirmAffected, setConfirmAffected] = useState<{
    title: string;
    message: string;
    affected: AffectedReservation[];
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fRes, bRes, eRes] = await Promise.all([
        fetch("/api/facilities", { cache: "no-store" }),
        fetch("/api/admin/schedule-blocks", { cache: "no-store" }),
        fetch("/api/equipment", { cache: "no-store" }),
      ]);
      if (!fRes.ok || !bRes.ok || !eRes.ok) {
        throw new Error("Gagal memuat data manajemen fasilitas.");
      }
      const [fJson, bJson, eJson] = await Promise.all([fRes.json(), bRes.json(), eRes.json()]);
      const facList: FacilityRow[] = fJson.facilities ?? [];
      setFacilities(facList);
      setBlocks(bJson.blocks ?? []);
      setEquipment(eJson.items ?? []);

      if (facList.length > 0) {
        setBlockFacId((prev) =>
          prev && facList.some((f) => f.facilityId === prev) ? prev : facList[0].facilityId
        );
        const targetFac =
          schedFacId !== "ALL"
            ? facList.find((f) => f.facilityId === schedFacId) ?? facList[0]
            : facList[0];
        const sampleSched = targetFac.schedules?.[0];
        if (sampleSched) {
          setOpenTime(sampleSched.openTime);
          setCloseTime(sampleSched.closeTime);
          setMaxAdvanceDays(sampleSched.maxAdvanceDays);
          setCheckInToleranceMin(sampleSched.checkInToleranceMin);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [schedFacId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!confirmAffected && !editFacTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmAffected(null);
        setEditFacTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmAffected, editFacTarget]);

  const handleSaveFacilityEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFacTarget) return;
    setNotice(null);
    const res = await fetch(`/api/admin/facilities/${editFacTarget.facilityId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityName: editFacName,
        locationArea: editFacLoc,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal mengubah data lapangan." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Data lapangan ${json.facility.facilityName} berhasil diperbarui.`,
    });
    setEditFacTarget(null);
    await loadAll();
  };

  const handleToggleFacilityStatus = async (
    fac: FacilityRow,
    nextStatus: "Active" | "Maintenance",
    confirmCancelAffected = false
  ) => {
    setNotice(null);
    const res = await fetch(`/api/admin/facilities/${fac.facilityId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus, confirmCancelAffected }),
    });
    const json = await res.json();
    if (res.status === 409 && json.requiresConfirmation) {
      setConfirmAffected({
        title: `Konfirmasi Status Maintenance: ${fac.facilityName}`,
        message: json.message,
        affected: json.affectedReservations ?? [],
        onConfirm: async () => {
          setConfirmAffected(null);
          await handleToggleFacilityStatus(fac, nextStatus, true);
        },
      });
      return;
    }
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal memperbarui status lapangan." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Status ${fac.facilityName} diubah menjadi ${nextStatus}${
        json.cancelledAffectedCount ? ` (${json.cancelledAffectedCount} reservasi terdampak dibatalkan & dinotifikasi)` : ""
      }.`,
    });
    await loadAll();
  };

  const handleAddFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/facilities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityName: newFacName,
        sportType: newFacType,
        locationArea: newFacLoc,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal menambah lapangan." });
      return;
    }
    setNotice({ type: "ok", text: `Lapangan ${json.facility.facilityName} berhasil ditambahkan.` });
    setNewFacName("");
    setNewFacLoc("");
    await loadAll();
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/schedules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityId: schedFacId,
        openTime,
        closeTime,
        slotDurationMin: 60,
        maxAdvanceDays,
        checkInToleranceMin,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal memperbarui jadwal operasional." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Aturan jadwal operasional diperbarui (H-${maxAdvanceDays}, toleransi check-in ${checkInToleranceMin} menit).`,
    });
    await loadAll();
  };

  const handleCreateBlock = async (
    e?: React.FormEvent,
    confirmCancelAffected = false
  ) => {
    if (e) e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/schedule-blocks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        facilityId: blockFacId,
        blockDate,
        startTime: blockStart,
        endTime: blockEnd,
        reason: blockReason,
        confirmCancelAffected,
      }),
    });
    const json = await res.json();
    if (res.status === 409 && json.requiresConfirmation) {
      setConfirmAffected({
        title: "Konfirmasi Blokir Slot Acara Kampus/UKM",
        message: json.message,
        affected: json.affectedReservations ?? [],
        onConfirm: async () => {
          setConfirmAffected(null);
          await handleCreateBlock(undefined, true);
        },
      });
      return;
    }
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal memblokir slot acara." });
      return;
    }
    setNotice({
      type: "ok",
      text: `Slot berhasil diblokir (${json.block.blockDate} ${json.block.startTime}-${json.block.endTime}).`,
    });
    setBlockReason("");
    await loadAll();
  };

  const handleDeleteBlock = async (blockId: string) => {
    setNotice(null);
    const res = await fetch(`/api/admin/schedule-blocks/${blockId}`, { method: "DELETE" });
    if (!res.ok) {
      setNotice({ type: "err", text: "Gagal menghapus blokir slot." });
      return;
    }
    setNotice({ type: "ok", text: "Blokir jadwal dihapus dan slot kembali dibuka." });
    await loadAll();
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const res = await fetch("/api/admin/equipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemName: eqName,
        category: eqCat,
        totalStock: eqStock,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ type: "err", text: json.error || "Gagal menambah peralatan." });
      return;
    }
    setNotice({ type: "ok", text: `Peralatan ${json.item.itemName} ditambahkan.` });
    setEqName("");
    await loadAll();
  };

  const handleAdjustStock = async (item: EquipmentRow, deltaTotal: number) => {
    setNotice(null);
    const nextTotal = Math.max(0, item.totalStock + deltaTotal);
    const nextAvail = Math.max(0, Math.min(nextTotal, item.availableStock + deltaTotal));
    try {
      const res = await fetch(`/api/admin/equipment/${item.itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ totalStock: nextTotal, availableStock: nextAvail }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: json.error || "Gagal memperbarui stok alat." });
        return;
      }
      setNotice({ type: "ok", text: `Stok ${item.itemName} diperbarui.` });
      await loadAll();
    } catch {
      setNotice({ type: "err", text: "Gangguan jaringan saat memperbarui stok alat." });
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Manajemen Fasilitas, Jadwal & Peralatan
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Kelola status lapangan (Active/Maintenance), jam buka, batas hari booking (H-N), toleransi check-in (15-20 menit), blokir acara kampus/UKM, dan stok alat.
        </p>
      </div>

      {/* Sub-menu Tab */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Submenu Manajemen Fasilitas">
        {[
          { id: "facilities", label: "Data Fasilitas" },
          { id: "schedules", label: "Jadwal Operasional & Blokir" },
          { id: "equipment", label: "Stok Peralatan" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id as typeof tab)}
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
          Memuat data fasilitas dan jadwal...
        </div>
      )}

      {!loading && error && (
        <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={loadAll}
            className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!loading && !error && tab === "facilities" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {facilities.map((fac) => (
              <article
                key={fac.facilityId}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-slate-500">{fac.facilityId}</p>
                    <h2 className="text-lg font-bold text-slate-900">{fac.facilityName}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {fac.sportType} | {fac.locationArea}
                    </p>
                  </div>
                  <StatusBadge status={fac.status} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditFacTarget(fac);
                      setEditFacName(fac.facilityName);
                      setEditFacLoc(fac.locationArea);
                    }}
                    className="min-h-[44px] px-4 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50"
                  >
                    Ubah Data
                  </button>
                  {fac.status === "Active" ? (
                    <button
                      type="button"
                      onClick={() => handleToggleFacilityStatus(fac, "Maintenance")}
                      className="min-h-[44px] px-4 rounded-md bg-amber-100 border border-amber-400 text-amber-950 text-xs font-bold hover:bg-amber-200"
                    >
                      Set Status Maintenance
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleFacilityStatus(fac, "Active")}
                      className="min-h-[44px] px-4 rounded-md bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                    >
                      Aktifkan Kembali (Active)
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>

          <form
            onSubmit={handleAddFacility}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Tambah Fasilitas Baru</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label htmlFor="fac-name" className="block text-xs font-semibold text-slate-800 mb-1">
                  Nama Lapangan
                </label>
                <input
                  id="fac-name"
                  type="text"
                  required
                  value={newFacName}
                  onChange={(e) => setNewFacName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="fac-type" className="block text-xs font-semibold text-slate-800 mb-1">
                  Cabang Olahraga
                </label>
                <select
                  id="fac-type"
                  value={newFacType}
                  onChange={(e) => setNewFacType(e.target.value as typeof newFacType)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
                >
                  <option value="Basketball">Basketball</option>
                  <option value="Futsal">Futsal</option>
                  <option value="Volleyball">Volleyball</option>
                  <option value="Badminton">Badminton</option>
                </select>
              </div>
              <div>
                <label htmlFor="fac-loc" className="block text-xs font-semibold text-slate-800 mb-1">
                  Area Lokasi
                </label>
                <input
                  id="fac-loc"
                  type="text"
                  required
                  value={newFacLoc}
                  onChange={(e) => setNewFacLoc(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-md bg-binus-navy text-white text-sm font-bold"
            >
              Tambah Fasilitas
            </button>
          </form>
        </div>
      )}

      {!loading && !error && tab === "schedules" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <form
            onSubmit={handleSaveSchedule}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              Pengaturan Jadwal Operasional
            </h2>
            <div>
              <label htmlFor="sched-fac" className="block text-xs font-semibold text-slate-800 mb-1">
                Terapkan ke Lapangan
              </label>
              <select
                id="sched-fac"
                value={schedFacId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSchedFacId(nextId);
                  const chosen =
                    nextId !== "ALL"
                      ? facilities.find((f) => f.facilityId === nextId)
                      : facilities[0];
                  const s = chosen?.schedules?.[0];
                  if (s) {
                    setOpenTime(s.openTime);
                    setCloseTime(s.closeTime);
                    setMaxAdvanceDays(s.maxAdvanceDays);
                    setCheckInToleranceMin(s.checkInToleranceMin);
                  }
                }}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sched-open" className="block text-xs font-semibold text-slate-800 mb-1">
                  Jam Buka (WIB)
                </label>
                <input
                  id="sched-open"
                  type="time"
                  value={openTime}
                  onChange={(e) => setOpenTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sched-close" className="block text-xs font-semibold text-slate-800 mb-1">
                  Jam Tutup (WIB)
                </label>
                <input
                  id="sched-close"
                  type="time"
                  value={closeTime}
                  onChange={(e) => setCloseTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sched-hn" className="block text-xs font-semibold text-slate-800 mb-1">
                  Batas Booking (H-N hari)
                </label>
                <input
                  id="sched-hn"
                  type="number"
                  min={0}
                  max={30}
                  value={maxAdvanceDays}
                  onChange={(e) => setMaxAdvanceDays(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sched-tol" className="block text-xs font-semibold text-slate-800 mb-1">
                  Toleransi Check-In (15 - 20 mnt)
                </label>
                <input
                  id="sched-tol"
                  type="number"
                  min={15}
                  max={20}
                  value={checkInToleranceMin}
                  onChange={(e) => setCheckInToleranceMin(Number(e.target.value) || 15)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold"
            >
              Simpan Pengaturan Jadwal
            </button>
          </form>

          <div className="space-y-4">
            <form
              onSubmit={(e) => handleCreateBlock(e, false)}
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-slate-900">
                Blokir Slot Acara Kampus / UKM (Menutup Seluruh Hall)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="blk-fac" className="block text-xs font-semibold text-slate-800 mb-1">
                    Lapangan Referensi Acara
                  </label>
                  <select
                    id="blk-fac"
                    value={blockFacId}
                    onChange={(e) => setBlockFacId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
                  >
                    {facilities.map((f) => (
                      <option key={f.facilityId} value={f.facilityId}>
                        {f.facilityName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="blk-date" className="block text-xs font-semibold text-slate-800 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="blk-date"
                    type="date"
                    required
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="blk-start" className="block text-xs font-semibold text-slate-800 mb-1">
                    Jam Mulai
                  </label>
                  <input
                    id="blk-start"
                    type="time"
                    required
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="blk-end" className="block text-xs font-semibold text-slate-800 mb-1">
                    Jam Selesai
                  </label>
                  <input
                    id="blk-end"
                    type="time"
                    required
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="blk-reason" className="block text-xs font-semibold text-slate-800 mb-1">
                  Alasan / Nama Acara Kampus / UKM
                </label>
                <input
                  id="blk-reason"
                  type="text"
                  required
                  minLength={3}
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="Contoh: Turnamen Futsal Antar Jurusan BINUS"
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-md bg-binus-orange text-slate-900 text-sm font-bold hover:bg-amber-400 transition-colors"
              >
                Blokir Slot Terpilih
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Daftar Blokir Jadwal Aktif</h3>
              {blocks.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada blokir jadwal acara kampus/UKM.</p>
              ) : (
                <div className="space-y-2">
                  {blocks.map((b) => (
                    <div
                      key={b.blockId}
                      className="rounded border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">
                          {b.facility.facilityName} | {b.blockDate} ({b.startTime}-{b.endTime})
                        </p>
                        <p className="text-slate-700">{b.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBlock(b.blockId)}
                        className="min-h-[36px] px-3 rounded bg-rose-100 text-rose-900 font-bold"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!loading && !error && tab === "equipment" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {equipment.map((eq) => (
              <div
                key={eq.itemId}
                className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-xs text-slate-500">Kategori: {eq.category}</p>
                  <h2 className="text-base font-bold text-slate-900">{eq.itemName}</h2>
                  <p className="text-sm text-slate-700 mt-1">
                    Tersedia: <span className="font-bold">{eq.availableStock}</span> / Total:{" "}
                    <span className="font-bold">{eq.totalStock}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAdjustStock(eq, -1)}
                    className="min-w-[44px] min-h-[44px] rounded border border-slate-300 font-bold text-lg hover:bg-slate-50"
                    aria-label={`Kurangi stok ${eq.itemName}`}
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustStock(eq, 1)}
                    className="min-w-[44px] min-h-[44px] rounded bg-binus-navy text-white font-bold text-lg hover:bg-binus-navy-dark"
                    aria-label={`Tambah stok ${eq.itemName}`}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddEquipment}
            className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">Tambah Jenis Peralatan Baru</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="eq-name" className="block text-xs font-semibold text-slate-800 mb-1">
                  Nama Alat
                </label>
                <input
                  id="eq-name"
                  type="text"
                  required
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="eq-cat" className="block text-xs font-semibold text-slate-800 mb-1">
                  Kategori
                </label>
                <select
                  id="eq-cat"
                  value={eqCat}
                  onChange={(e) => setEqCat(e.target.value as typeof eqCat)}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
                >
                  <option value="Ball">Ball</option>
                  <option value="Shuttle">Shuttle</option>
                  <option value="Net">Net</option>
                </select>
              </div>
              <div>
                <label htmlFor="eq-stock" className="block text-xs font-semibold text-slate-800 mb-1">
                  Stok Awal
                </label>
                <input
                  id="eq-stock"
                  type="number"
                  min={0}
                  required
                  value={eqStock}
                  onChange={(e) => setEqStock(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-md bg-binus-navy text-white text-sm font-bold"
            >
              Simpan Alat Baru
            </button>
          </form>
        </div>
      )}

      {/* Modal Ubah Data Lapangan (UC-7 S-1) */}
      {editFacTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Ubah Data ${editFacTarget.facilityName}`}
          onClick={() => setEditFacTarget(null)}
        >
          <form
            onSubmit={handleSaveFacilityEdit}
            className="w-full max-w-md bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-base font-bold text-slate-900">
                Ubah Data Lapangan ({editFacTarget.facilityId})
              </h2>
              <button
                type="button"
                onClick={() => setEditFacTarget(null)}
                aria-label="Tutup form ubah lapangan"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label htmlFor="edit-fac-name" className="block text-xs font-semibold text-slate-800 mb-1">
                Nama Lapangan
              </label>
              <input
                id="edit-fac-name"
                type="text"
                required
                minLength={3}
                value={editFacName}
                onChange={(e) => setEditFacName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-fac-loc" className="block text-xs font-semibold text-slate-800 mb-1">
                Area Lokasi
              </label>
              <input
                id="edit-fac-loc"
                type="text"
                required
                minLength={3}
                value={editFacLoc}
                onChange={(e) => setEditFacLoc(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setEditFacTarget(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Reservasi Terdampak (UC-7 AF 4a) */}
      {confirmAffected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={confirmAffected.title}
          onClick={() => setConfirmAffected(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h2 className="text-base font-bold text-rose-900">{confirmAffected.title}</h2>
              <button
                type="button"
                onClick={() => setConfirmAffected(null)}
                aria-label="Tutup konfirmasi"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-800">{confirmAffected.message}</p>
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded p-3 bg-slate-50 space-y-2 text-xs">
              {confirmAffected.affected.map((a) => (
                <div key={a.reservationId} className="flex justify-between gap-2 border-b border-slate-200 pb-1 last:border-0">
                  <span className="font-semibold text-slate-900">
                    {a.userName} ({a.reservationId})
                    {a.facilityName ? ` - ${a.facilityName}` : ""}
                  </span>
                  <span className="text-slate-700">
                    {a.bookingDate} {a.startTime}-{a.endTime}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAffected(null)}
                className="flex-1 min-h-[44px] px-4 rounded-md border border-slate-300 text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmAffected.onConfirm}
                className="flex-1 min-h-[44px] px-4 rounded-md bg-rose-700 text-white text-sm font-bold"
              >
                Konfirmasi & Kirim Notifikasi Pembatalan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
