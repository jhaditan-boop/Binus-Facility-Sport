"use client";

import React, { useEffect } from "react";
import { CloseIcon } from "@/components/Icons";

export interface NotificationItem {
  notificationId: string;
  channel: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  loading: boolean;
  error: string | null;
  onMarkRead: (id: string) => Promise<void>;
  onRefresh: () => void;
}

export function NotificationDrawer({
  open,
  onClose,
  notifications,
  loading,
  error,
  onMarkRead,
  onRefresh,
}: NotificationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-label="Pusat Notifikasi Email, WhatsApp, dan Sistem"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white h-full shadow-xl border-l border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 bg-white text-slate-900">
          <div>
            <h2 className="text-base font-bold text-slate-900">Notifikasi Layanan</h2>
            <p className="text-xs text-slate-500">
              Simulasi log Email, WhatsApp, dan pengingat sistem
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel notifikasi"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 bg-surface">
          <button
            type="button"
            onClick={onRefresh}
            className="min-h-[44px] px-3 text-xs font-semibold text-binus-navy hover:underline"
          >
            Muat Ulang
          </button>
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={() => onMarkRead("all")}
              className="min-h-[44px] px-3 text-xs font-semibold text-binus-navy hover:underline"
            >
              Tandai Semua Dibaca
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              Memuat daftar notifikasi...
            </div>
          )}

          {!loading && error && (
            <div className="rounded-md border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
              <p className="font-semibold">Gagal memuat notifikasi</p>
              <p className="mt-1">{error}</p>
            </div>
          )}

          {!loading && !error && notifications.length === 0 && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              Belum ada notifikasi. Konfirmasi booking, pengingat, dan status pembatalan akan muncul di sini.
            </div>
          )}

          {!loading &&
            !error &&
            notifications.map((n) => (
              <div
                key={n.notificationId}
                className={`rounded-md border p-3.5 ${
                  n.isRead
                    ? "bg-white border-slate-200"
                    : "bg-binus-navy-soft border-binus-navy/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold">
                    {n.channel}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(n.createdAt).toLocaleString("id-ID", {
                      timeZone: "Asia/Jakarta",
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    WIB
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-slate-900">{n.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{n.message}</p>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.notificationId)}
                    className="mt-2 min-h-[36px] text-xs font-semibold text-binus-navy hover:underline"
                  >
                    Tandai sudah dibaca
                  </button>
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
