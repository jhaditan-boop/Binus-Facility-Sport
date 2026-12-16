"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";

interface OpenMatchRow {
  matchId: string;
  title: string;
  maxPlayers: number;
  currentPlayers: number;
  status: "Open" | "Full" | "Closed";
  reservation: {
    reservationId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
    status: string;
    facility: { facilityName: string; sportType: string };
    registeredUser: {
      user: { userId: string; fullName: string; role: string };
    };
  };
  participants: Array<{
    user: { userId: string; fullName: string; role: string };
  }>;
}

interface HostReservationOption {
  reservationId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  facility: { facilityName: string; sportType: string };
  openMatch: { matchId: string } | null;
}

export function OpenMatchClient({ currentUserId }: { currentUserId: string }) {
  const [matches, setMatches] = useState<OpenMatchRow[]>([]);
  const [hostCandidates, setHostCandidates] = useState<HostReservationOption[]>([]);
  const [sportFilter, setSportFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [selectedResId, setSelectedResId] = useState("");
  const [title, setTitle] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (sportFilter !== "ALL") qs.set("sportType", sportFilter);
      if (dateFilter) qs.set("date", dateFilter);
      if (statusFilter !== "ALL") qs.set("status", statusFilter);

      const [matchRes, myRes] = await Promise.all([
        fetch(`/api/open-matches?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/reservations?status=Confirmed", { cache: "no-store" }),
      ]);

      if (!matchRes.ok) throw new Error("Gagal memuat daftar Open Match.");
      const matchJson = await matchRes.json();
      setMatches(matchJson.matches ?? []);

      if (myRes.ok) {
        const myJson = await myRes.json();
        const eligible: HostReservationOption[] = (myJson.reservations ?? []).filter(
          (r: HostReservationOption) => r.status === "Confirmed" && !r.openMatch
        );
        setHostCandidates(eligible);
        setSelectedResId((prev) =>
          prev && eligible.some((e) => e.reservationId === prev)
            ? prev
            : eligible[0]?.reservationId || ""
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [sportFilter, dateFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/open-matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId: selectedResId,
          title,
          maxPlayers,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal membuat lobi Open Match." });
        return;
      }
      setFeedback({ type: "ok", text: `Lobi "${json.openMatch.title}" berhasil diterbitkan.` });
      setTitle("");
      setSelectedResId("");
      await loadData();
    } catch {
      setFeedback({ type: "err", text: "Gangguan jaringan saat menerbitkan lobi." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (matchId: string) => {
    setJoiningId(matchId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/open-matches/${matchId}/join`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal bergabung ke lobi." });
        await loadData();
        return;
      }
      setFeedback({
        type: "ok",
        text: `Berhasil bergabung pada "${json.openMatch.title}" (${json.openMatch.currentPlayers}/${json.openMatch.maxPlayers} pemain tambahan).`,
      });
      await loadData();
    } catch {
      setFeedback({ type: "err", text: "Gangguan jaringan saat bergabung." });
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Open Match / Cari Teman Main
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Pemegang reservasi Confirmed dapat membuka lobi untuk mencari pemain tambahan, dan civitas lain dapat langsung bergabung.
        </p>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-lg border p-4 text-sm font-semibold ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Form Host Membuka Open Match (S-1) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          Buka Lobi Open Match dari Reservasi Anda
        </h2>
        {hostCandidates.length === 0 ? (
          <div className="text-sm text-slate-700 flex flex-wrap items-center gap-3">
            <span>
              Anda belum memiliki reservasi berstatus Confirmed yang belum memiliki lobi Open Match.
            </span>
            <Link
              href="/schedule"
              className="min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-xs font-bold inline-flex items-center"
            >
              Pesan Lapangan Dulu
            </Link>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label htmlFor="om-res" className="block text-xs font-semibold text-slate-800 mb-1">
                Pilih Reservasi Confirmed
              </label>
              <select
                id="om-res"
                value={selectedResId}
                onChange={(e) => setSelectedResId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
              >
                {hostCandidates.map((r) => (
                  <option key={r.reservationId} value={r.reservationId}>
                    {r.facility.facilityName} ({r.bookingDate} {r.startTime}-{r.endTime})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-4">
              <label htmlFor="om-title-in" className="block text-xs font-semibold text-slate-800 mb-1">
                Judul Sesi
              </label>
              <input
                id="om-title-in"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Sparring Badminton Ganda"
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="om-qty-in" className="block text-xs font-semibold text-slate-800 mb-1">
                Pemain Tambahan
              </label>
              <input
                id="om-qty-in"
                type="number"
                min={1}
                max={20}
                required
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Math.max(1, Number(e.target.value) || 1))}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] px-4 rounded-md bg-binus-orange text-slate-900 text-sm font-bold hover:bg-amber-400 transition-colors"
              >
                {submitting ? "Menyimpan..." : "Buka Lobi"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Filter Daftar Open Match */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="om-sport-filter" className="block text-xs font-semibold text-slate-700 mb-1">
            Cabang Olahraga
          </label>
          <select
            id="om-sport-filter"
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Cabang</option>
            <option value="Basketball">Basketball</option>
            <option value="Futsal">Futsal</option>
            <option value="Volleyball">Volleyball</option>
            <option value="Badminton">Badminton</option>
          </select>
        </div>

        <div>
          <label htmlFor="om-date-filter" className="block text-xs font-semibold text-slate-700 mb-1">
            Tanggal Main
          </label>
          <input
            id="om-date-filter"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          />
        </div>

        <div>
          <label htmlFor="om-status-filter" className="block text-xs font-semibold text-slate-700 mb-1">
            Status Lobi
          </label>
          <select
            id="om-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Status</option>
            <option value="Open">Open</option>
            <option value="Full">Full</option>
            <option value="Closed">Closed</option>
          </select>
        </div>
      </section>

      {/* Daftar Lobi */}
      {loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Memuat daftar lobi Open Match...
        </div>
      )}

      {!loading && error && (
        <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
          <p className="font-bold">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {!loading && !error && matches.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Belum ada lobi Open Match yang sesuai filter. Anda dapat membuat lobi baru dari reservasi aktif Anda.
        </div>
      )}

      {!loading && !error && matches.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {matches.map((m) => {
            const isHost = m.reservation.registeredUser.user.userId === currentUserId;
            const alreadyJoined = m.participants.some((p) => p.user.userId === currentUserId);
            const canJoin =
              m.status === "Open" &&
              m.reservation.status === "Confirmed" &&
              !isHost &&
              !alreadyJoined &&
              m.currentPlayers < m.maxPlayers;

            return (
              <article
                key={m.matchId}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-binus-navy">
                        {m.reservation.facility.facilityName}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900">{m.title}</h3>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>

                  <p className="text-sm text-slate-600">
                    Jadwal: {m.reservation.bookingDate} | {m.reservation.startTime} -{" "}
                    {m.reservation.endTime} WIB
                  </p>
                  <p className="text-xs text-slate-500">
                    Host: <span className="font-semibold text-slate-900">{m.reservation.registeredUser.user.fullName}</span>{" "}
                    ({m.reservation.registeredUser.user.role})
                  </p>

                  <div className="rounded bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-900">
                      Kuota Pemain Tambahan: {m.currentPlayers} / {m.maxPlayers} terisi
                    </p>
                    {m.participants.length > 0 ? (
                      <p className="text-slate-700">
                        Peserta: {m.participants.map((p) => p.user.fullName).join(", ")}
                      </p>
                    ) : (
                      <p className="text-slate-600">Belum ada peserta tambahan yang bergabung.</p>
                    )}
                  </div>
                </div>

                {canJoin ? (
                  <button
                    type="button"
                    disabled={joiningId === m.matchId}
                    onClick={() => handleJoin(m.matchId)}
                    className="w-full min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold hover:bg-binus-navy-dark"
                  >
                    {joiningId === m.matchId ? "Memproses..." : "Join Match"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full min-h-[44px] px-4 rounded-md bg-slate-200 text-slate-700 text-xs font-semibold"
                  >
                    {isHost
                      ? "Anda adalah Host Lobi Ini"
                      : alreadyJoined
                        ? "Anda Sudah Bergabung"
                        : m.status === "Full"
                          ? "Kuota Sudah Penuh (Full)"
                          : "Lobi Ditutup"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
