"use client";

import React, { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { CloseIcon } from "@/components/Icons";

interface FacilityOption {
  facilityId: string;
  facilityName: string;
  sportType: string;
}

interface DamageReportRow {
  reportId: string;
  description: string;
  photoUrl: string;
  severity: "Low" | "Med" | "High";
  status: "Open" | "InProgress" | "Fixed";
  reportedAt: string;
  facility: { facilityName: string };
}

export function DamageReportClient({ facilities }: { facilities: FacilityOption[] }) {
  const [facilityId, setFacilityId] = useState(facilities[0]?.facilityId || "");
  const [severity, setSeverity] = useState<"Low" | "Med" | "High">("Med");
  const [description, setDescription] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; caption: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [reports, setReports] = useState<DamageReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/damage-reports", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat laporan kerusakan.");
      setReports(data.reports ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (!lightboxPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxPhoto(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxPhoto]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!photoFile) {
      setFeedback({ type: "err", text: "Silakan unggah foto bukti kerusakan (JPG/PNG/WebP, maks 5 MB)." });
      return;
    }
    if (photoFile.size > 5 * 1024 * 1024) {
      setFeedback({ type: "err", text: "Ukuran foto melebihi batas maksimal 5 MB." });
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("facilityId", facilityId);
      fd.append("severity", severity);
      fd.append("description", description);
      fd.append("photo", photoFile);

      const res = await fetch("/api/damage-reports", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error || "Gagal mengirim laporan kerusakan." });
        return;
      }

      setFeedback({
        type: "ok",
        text: `Tiket laporan ${json.report.reportId} berstatus Open berhasil dikirim ke Administrator.`,
      });
      setDescription("");
      setPhotoFile(null);
      const fileInput = document.getElementById("damage-photo-input") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      await loadReports();
    } catch {
      setFeedback({ type: "err", text: "Gangguan jaringan saat mengirim laporan." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Lapor Kerusakan Fasilitas
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Laporkan kerusakan lapangan atau perlengkapan GOR disertai tingkat keparahan dan foto bukti (JPG/PNG/WebP maksimal 5 MB).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Lapor Kerusakan (UC-12) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Formulir Laporan Baru</h2>

          {feedback && (
            <div
              role="alert"
              className={`rounded-md border p-3.5 text-sm font-semibold ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                  : "bg-rose-50 border-rose-300 text-rose-900"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="damage-facility" className="block text-sm font-semibold text-slate-900 mb-1">
                Lapangan Terdampak
              </label>
              <select
                id="damage-facility"
                value={facilityId}
                onChange={(e) => setFacilityId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
              >
                {facilities.map((f) => (
                  <option key={f.facilityId} value={f.facilityId}>
                    {f.facilityName} ({f.sportType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="damage-severity" className="block text-sm font-semibold text-slate-900 mb-1">
                Tingkat Keparahan
              </label>
              <select
                id="damage-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as "Low" | "Med" | "High")}
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
              >
                <option value="Low">Low (Ringan)</option>
                <option value="Med">Medium (Sedang)</option>
                <option value="High">High (Kritis / Berbahaya)</option>
              </select>
            </div>

            <div>
              <label htmlFor="damage-desc" className="block text-sm font-semibold text-slate-900 mb-1">
                Deskripsi Kerusakan
              </label>
              <textarea
                id="damage-desc"
                rows={4}
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Ring basket sisi selatan longgar, lampu sudut mati, atau net sobek."
                className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="damage-photo-input" className="block text-sm font-semibold text-slate-900 mb-1">
                Foto Bukti Kerusakan (JPG, PNG, WebP, maks 5 MB)
              </label>
              <input
                id="damage-photo-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="w-full min-h-[44px] text-sm text-slate-700 file:mr-3 file:min-h-[40px] file:px-3 file:rounded-md file:border-0 file:bg-slate-100 file:text-slate-900 file:font-semibold"
              />
              {photoFile && (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-slate-600">
                    Berkas dipilih: {photoFile.name} ({(photoFile.size / (1024 * 1024)).toFixed(2)} MB)
                  </p>
                  {photoPreviewUrl && (
                    <img
                      src={photoPreviewUrl}
                      alt="Pratinjau foto kerusakan"
                      className="w-40 h-28 object-cover rounded-md border border-slate-200 bg-slate-100"
                    />
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold hover:bg-binus-navy-dark disabled:opacity-60"
            >
              {submitting ? "Mengirim Tiket..." : "Kirim Laporan Kerusakan"}
            </button>
          </form>
        </section>

        {/* Daftar Tiket Pelapor */}
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Riwayat Laporan Kerusakan Anda
          </h2>

          {loading && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 text-sm text-slate-700">
              Memuat daftar tiket laporan...
            </div>
          )}

          {!loading && error && (
            <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
              <p className="font-bold">{error}</p>
              <button
                type="button"
                onClick={loadReports}
                className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {!loading && !error && reports.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 text-sm text-slate-700">
              Anda belum pernah mengirimkan laporan kerusakan fasilitas. Gunakan formulir di samping bila menemukan kerusakan di GOR.
            </div>
          )}

          {!loading && !error && reports.length > 0 && (
            <div className="space-y-3">
              {reports.map((rep) => (
                <article
                  key={rep.reportId}
                  className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row gap-4"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxPhoto({
                        url: rep.photoUrl,
                        caption: `${rep.reportId} · ${rep.facility.facilityName}`,
                      })
                    }
                    className="w-full sm:w-32 h-24 rounded border border-slate-200 shrink-0 overflow-hidden bg-slate-100 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-binus-navy"
                    aria-label={`Perbesar foto kerusakan ${rep.reportId}`}
                  >
                    <img
                      src={rep.photoUrl}
                      alt={`Foto kerusakan ${rep.facility.facilityName} (${rep.reportId})`}
                      width={120}
                      height={90}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-slate-500">{rep.reportId}</p>
                        <h3 className="text-sm font-bold text-slate-900">
                          {rep.facility.facilityName}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={rep.severity} />
                        <StatusBadge status={rep.status} />
                      </div>
                    </div>
                    <p className="text-sm text-slate-700">{rep.description}</p>
                    <p className="text-xs text-slate-500">
                      Dilaporkan:{" "}
                      {new Date(rep.reportedAt).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta",
                      })}{" "}
                      WIB
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Foto Kerusakan"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-sm font-bold text-slate-900">{lightboxPhoto.caption}</p>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.caption}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
