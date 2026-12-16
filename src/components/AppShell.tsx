"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BellIcon,
  CalendarSlotIcon,
  CourtPlayersIcon,
  FeedbackNoteIcon,
  ReportChartIcon,
  TicketCardIcon,
  WrenchAlertIcon,
} from "@/components/Icons";
import { LiquidGlassNav, NavMenuItem } from "@/components/LiquidGlassNav";
import { NotificationDrawer, NotificationItem } from "@/components/NotificationDrawer";

export interface AppUserSummary {
  userId: string;
  fullName: string;
  email: string;
  role: "Student" | "Lecturer" | "Staff" | "Admin";
  nimOrNik?: string;
  assignedUnit?: string;
}

interface AppShellProps {
  user: AppUserSummary;
  openDamageAlertCount?: number;
  children: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

export function AppShell({ user, openDamageAlertCount = 0, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdmin = user.role === "Admin";

  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    setNotifError(null);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal mengambil notifikasi.");
      const data = await res.json();
      setNotifications(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch (e) {
      setNotifError(e instanceof Error ? e.message : "Terjadi gangguan jaringan.");
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!profileOpen) return;
    const close = () => setProfileOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileOpen(false);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [profileOpen]);

  const handleMarkRead = async (id: string) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    await loadNotifications();
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const userNavItems: NavMenuItem[] = [
    { href: "/schedule", label: "Jadwal", shortLabel: "Jadwal", Icon: CalendarSlotIcon },
    { href: "/my-bookings", label: "My Bookings", shortLabel: "Booking", Icon: TicketCardIcon },
    { href: "/open-match", label: "Open Match", shortLabel: "Match", Icon: CourtPlayersIcon },
    { href: "/damage-report", label: "Lapor Rusak", shortLabel: "Lapor", Icon: WrenchAlertIcon },
    { href: "/feedback", label: "Kritik & Saran", shortLabel: "Saran", Icon: FeedbackNoteIcon },
  ];

  const adminNavItems: NavMenuItem[] = [
    { href: "/admin/records", label: "Catatan Operasional", shortLabel: "Catatan", Icon: TicketCardIcon },
    { href: "/admin/facilities", label: "Fasilitas & Jadwal", shortLabel: "Fasilitas", Icon: CalendarSlotIcon },
    { href: "/admin/feedback", label: "Umpan Balik GOR", shortLabel: "Masukan", Icon: FeedbackNoteIcon },
    { href: "/admin/reports", label: "Laporan", shortLabel: "Laporan", Icon: ReportChartIcon },
  ];

  const navItems = isAdmin ? adminNavItems : userNavItems;
  const roleKey = isAdmin ? "admin" : "user";

  return (
    <div className="min-h-screen flex flex-col bg-surface">
      {/* Header utama identitas kampus BINUS @Malang dengan taskbar Liquid Glass di Desktop */}
      <header className="sticky top-0 z-30 lg-header-surface text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="h-[3px] bg-binus-orange" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href={isAdmin ? "/admin/records" : "/schedule"}
              className="min-h-[44px] flex items-center gap-2.5 sm:gap-3 rounded-lg px-1.5 py-1 hover:bg-slate-100/80 transition-colors"
            >
              <Image
                src="/images/images.png"
                alt="BINUS University"
                width={120}
                height={72}
                priority
                className="h-8 sm:h-9 w-auto object-contain shrink-0"
              />
              <span
                className="h-6 sm:h-7 w-px bg-slate-300 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0 leading-tight">
                <span className="block text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
                  Sports Hall
                </span>
                <span className="block text-[11px] text-slate-500 truncate">
                  {isAdmin ? "Panel Admin @Malang" : "@Malang"}
                </span>
              </div>
            </Link>
          </div>

          {/* Taskbar Liquid Glass Desktop (tetap di atas untuk PC/Desktop >= 1024px) */}
          <LiquidGlassNav
            items={navItems}
            pathname={pathname}
            variant="desktop"
            roleKey={roleKey}
            ariaLabel="Navigasi Utama"
          />

          {/* Aksi kanan: Notifikasi dan Profil Akun di seluruh ukuran layar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                loadNotifications();
              }}
              aria-label={`Buka notifikasi (${unreadCount} belum dibaca)`}
              className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <BellIcon className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-binus-orange text-slate-900 text-[11px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="relative pl-1.5 sm:pl-2 border-l border-slate-200">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label={`Menu akun ${user.fullName}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setProfileOpen((v) => !v);
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center gap-2 rounded-md px-1.5 sm:px-2 py-1 hover:bg-slate-100 transition-colors"
              >
                <span
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-binus-navy-soft text-binus-navy border border-binus-navy/20 font-bold text-xs flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {getInitials(user.fullName)}
                </span>
                <span className="hidden xl:block max-w-[150px] text-left">
                  <span className="block text-xs font-semibold text-slate-900 truncate">{user.fullName}</span>
                  <span className="block text-[11px] text-slate-500 truncate">{user.role}</span>
                </span>
                <svg className="hidden sm:block w-4 h-4 text-slate-500" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.06l3.71-3.83a.75.75 0 1 1 1.08 1.04l-4.25 4.39a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z" />
                </svg>
              </button>
              {profileOpen && (
                <div
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-800 shadow-xl"
                >
                  <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-bold text-slate-900 truncate">{user.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {user.role}
                      {user.nimOrNik ? ` · ${user.nimOrNik}` : ""}
                    </p>
                  </div>
                  <Link
                    href="/kiosk"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="min-h-[44px] px-4 py-2.5 text-sm font-medium flex items-center hover:bg-slate-50"
                  >
                    Buka Layar Kiosk GOR
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="min-h-[44px] w-full border-t border-slate-100 px-4 py-2.5 text-left text-sm font-semibold text-rose-700 flex items-center hover:bg-rose-50"
                  >
                    Keluar
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Banner peringatan Admin bila ada tiket kerusakan Open (FR 7.2) */}
      {isAdmin && openDamageAlertCount > 0 && (
        <div className="bg-binus-orange-soft border-b border-amber-300 text-slate-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2 font-semibold">
              <WrenchAlertIcon className="w-4 h-4 text-binus-orange-dark shrink-0" />
              <span>
                Peringatan Perawatan: Terdapat {openDamageAlertCount} tiket laporan kerusakan berstatus Open yang perlu ditinjau.
              </span>
            </div>
            <Link
              href="/admin/records?tab=damages"
              className="min-h-[36px] inline-flex items-center font-bold text-binus-navy underline"
            >
              Tinjau Tiket Kerusakan
            </Link>
          </div>
        </div>
      )}

      {/* Konten utama dengan ruang aman bawah untuk taskbar Liquid Glass seluler (Android/iOS) */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-28 lg:pb-12 scroll-pb-28">
        {children}
      </main>

      <footer className="hidden lg:block border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-slate-500">
          <span>&copy; {new Date().getFullYear()} BINUS University @Malang &middot; Sports Hall</span>
          <span>Sistem Reservasi Fasilitas Olahraga</span>
        </div>
      </footer>

      {/* Taskbar Liquid Glass Seluler (tetap di bawah untuk Android/iOS < 1024px) */}
      <LiquidGlassNav
        items={navItems}
        pathname={pathname}
        variant="mobile"
        roleKey={roleKey}
        ariaLabel="Navigasi Bawah Seluler"
      />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        loading={notifLoading}
        error={notifError}
        onMarkRead={handleMarkRead}
        onRefresh={loadNotifications}
      />
    </div>
  );
}