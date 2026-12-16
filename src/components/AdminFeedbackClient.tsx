"use client";

import React, { useCallback, useEffect, useState } from "react";

interface AdminFeedbackRow {
  feedbackId: string;
  category: "Facility" | "Service" | "Cleanliness";
  rating: number;
  comment: string;
  adminResponse: string | null;
  createdAt: string;
  author: {
    fullName: string;
    role: string;
    registeredUser: { nimOrNik: string } | null;
  };
}

export function AdminFeedbackClient() {
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [ratingFilter, setRatingFilter] = useState("ALL");
  const [items, setItems] = useState<AdminFeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (categoryFilter !== "ALL") qs.set("category", categoryFilter);
      if (ratingFilter !== "ALL") qs.set("rating", ratingFilter);

      const res = await fetch(`/api/admin/feedback?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat umpan balik pengguna.");
      const list: AdminFeedbackRow[] = data.feedbacks ?? [];
      setItems(list);
      const initDrafts: Record<string, string> = {};
      for (const f of list) {
        initDrafts[f.feedbackId] = f.adminResponse ?? "";
      }
      setDrafts(initDrafts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, ratingFilter]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const handleSaveResponse = async (feedbackId: string) => {
    const text = (drafts[feedbackId] || "").trim();
    if (text.length < 3) {
      setNotice({ type: "err", text: "Tanggapan admin minimal 3 karakter." });
      return;
    }
    setSavingId(feedbackId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/feedback/${feedbackId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminResponse: text }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: json.error || "Gagal menyimpan tanggapan." });
        return;
      }
      setNotice({ type: "ok", text: `Tanggapan untuk ${feedbackId} berhasil disimpan.` });
      await loadFeedback();
    } catch {
      setNotice({ type: "err", text: "Gangguan jaringan saat menyimpan tanggapan." });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold text-slate-900">
          Umpan Balik Pengguna (Kritik & Saran GOR)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Tinjau kritik dan saran civitas berdasarkan kategori atau rating serta berikan tanggapan tindak lanjut.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="adm-fb-cat" className="block text-xs font-semibold text-slate-700 mb-1">
            Filter Kategori
          </label>
          <select
            id="adm-fb-cat"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Kategori</option>
            <option value="Facility">Facility</option>
            <option value="Service">Service</option>
            <option value="Cleanliness">Cleanliness</option>
          </select>
        </div>

        <div>
          <label htmlFor="adm-fb-rate" className="block text-xs font-semibold text-slate-700 mb-1">
            Filter Rating
          </label>
          <select
            id="adm-fb-rate"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-md border border-slate-300 bg-white text-sm"
          >
            <option value="ALL">Semua Rating (1 - 5)</option>
            <option value="5">5</option>
            <option value="4">4</option>
            <option value="3">3</option>
            <option value="2">2</option>
            <option value="1">1</option>
          </select>
        </div>
      </section>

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
          Memuat daftar kritik dan saran...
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
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-700">
          Belum ada kritik atau saran yang sesuai dengan filter.
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <div className="space-y-4">
          {items.map((fb) => (
            <article
              key={fb.feedbackId}
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-binus-navy-soft text-binus-navy-dark text-xs font-bold">
                    {fb.category}
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    Rating {fb.rating}/5
                  </span>
                  <span className="text-xs text-slate-500">
                    oleh {fb.author.fullName} ({fb.author.role}
                    {fb.author.registeredUser ? ` - ${fb.author.registeredUser.nimOrNik}` : ""})
                  </span>
                </div>
                <span className="font-mono text-xs text-slate-500">{fb.feedbackId}</span>
              </div>

              <p className="text-sm text-slate-800">{fb.comment}</p>
              <p className="text-xs text-slate-500">
                Dikirim:{" "}
                {new Date(fb.createdAt).toLocaleString("id-ID", {
                  timeZone: "Asia/Jakarta",
                })}{" "}
                WIB
              </p>

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <label
                  htmlFor={`resp-${fb.feedbackId}`}
                  className="block text-xs font-semibold text-slate-800"
                >
                  Tanggapan Administrator
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id={`resp-${fb.feedbackId}`}
                    type="text"
                    value={drafts[fb.feedbackId] ?? ""}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [fb.feedbackId]: e.target.value }))
                    }
                    placeholder="Tulis tanggapan tindak lanjut..."
                    className="flex-1 min-h-[44px] px-3 rounded-md border border-slate-300 text-sm"
                  />
                  <button
                    type="button"
                    disabled={savingId === fb.feedbackId}
                    onClick={() => handleSaveResponse(fb.feedbackId)}
                    className="min-h-[44px] px-4 rounded-md bg-binus-navy text-white text-xs font-bold hover:bg-binus-navy-dark"
                  >
                    {savingId === fb.feedbackId ? "Menyimpan..." : "Simpan Tanggapan"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
