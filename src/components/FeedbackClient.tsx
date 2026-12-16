"use client";

import React, { useCallback, useEffect, useState } from "react";

interface FeedbackRow {
  feedbackId: string;
  category: "Facility" | "Service" | "Cleanliness";
  rating: number;
  comment: string;
  adminResponse: string | null;
  createdAt: string;
}

export function FeedbackClient() {
  const [category, setCategory] = useState<"Facility" | "Service" | "Cleanliness">("Facility");
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/feedback", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat riwayat masukan.");
      setItems(data.feedbacks ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (rating < 1 || rating > 5 || !comment.trim()) {
      setNotice({
        type: "err",
        text: "Harap pilih rating (1 sampai 5) dan tuliskan komentar terlebih dahulu.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, rating, comment: comment.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: json.error || "Gagal mengirim kritik dan saran." });
        return;
      }
      setNotice({
        type: "ok",
        text: json.message || "Terima kasih atas kritik dan saran Anda.",
      });
      setRating(0);
      setComment("");
      await loadFeedback();
    } catch {
      setNotice({ type: "err", text: "Gangguan jaringan saat mengirim masukan." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Kritik & Saran Operasional GOR
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Sampaikan penilaian dan masukan terkait fasilitas, pelayanan, maupun kebersihan Sports and Multipurpose Hall.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Kirim Kritik & Saran</h2>

          {notice && (
            <div
              role="alert"
              className={`rounded-md border p-3.5 text-sm font-semibold ${
                notice.type === "ok"
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                  : "bg-rose-50 border-rose-300 text-rose-900"
              }`}
            >
              {notice.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="fb-category" className="block text-sm font-semibold text-slate-900 mb-1">
                Kategori Masukan
              </label>
              <select
                id="fb-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as "Facility" | "Service" | "Cleanliness")
                }
                className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
              >
                <option value="Facility">Facility (Fasilitas & Lapangan)</option>
                <option value="Service">Service (Pelayanan GOR & Kiosk)</option>
                <option value="Cleanliness">Cleanliness (Kebersihan)</option>
              </select>
            </div>

            <div>
              <span className="block text-sm font-semibold text-slate-900 mb-1.5">
                Rating (Skala 1 - 5)
              </span>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Rating 1 sampai 5">
                {[1, 2, 3, 4, 5].map((val) => {
                  const selected = rating === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRating(val)}
                      className={`min-w-[48px] min-h-[44px] px-3 rounded-md border text-sm font-bold ${
                        selected
                          ? "bg-binus-orange text-slate-900 border-binus-orange-dark"
                          : "bg-white text-slate-800 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="fb-comment" className="block text-sm font-semibold text-slate-900 mb-1">
                Komentar (Wajib)
              </label>
              <textarea
                id="fb-comment"
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tuliskan kritik, saran, atau evaluasi operasional GOR di sini."
                className="w-full px-3 py-2 rounded-md border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] px-4 rounded-md bg-binus-navy text-white text-sm font-bold hover:bg-binus-navy-dark disabled:opacity-60"
            >
              {submitting ? "Mengirim..." : "Kirim Kritik & Saran"}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Riwayat Masukan & Tanggapan Admin
          </h2>

          {loading && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 text-sm text-slate-700">
              Memuat daftar masukan Anda...
            </div>
          )}

          {!loading && error && (
            <div className="bg-rose-50 border border-rose-300 rounded-lg p-5 text-sm text-rose-900">
              <p className="font-bold">{error}</p>
              <button
                type="button"
                onClick={loadFeedback}
                className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {!loading && !error && items.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 text-sm text-slate-700">
              Belum ada kritik atau saran yang Anda kirimkan.
            </div>
          )}

          {!loading && !error && items.length > 0 && (
            <div className="space-y-3">
              {items.map((fb) => (
                <article
                  key={fb.feedbackId}
                  className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded bg-binus-navy-soft text-binus-navy-dark text-xs font-bold">
                        {fb.category}
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        Rating: {fb.rating}/5
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 font-mono">{fb.feedbackId}</span>
                  </div>

                  <p className="text-sm text-slate-800">{fb.comment}</p>
                  <p className="text-xs text-slate-500">
                    Dikirim:{" "}
                    {new Date(fb.createdAt).toLocaleString("id-ID", {
                      timeZone: "Asia/Jakarta",
                    })}{" "}
                    WIB
                  </p>

                  {fb.adminResponse ? (
                    <div className="rounded bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950">
                      <p className="font-bold">Tanggapan Administrator:</p>
                      <p className="mt-0.5">{fb.adminResponse}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Menunggu tanggapan Administrator.</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
