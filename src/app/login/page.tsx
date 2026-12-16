"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TicketCardIcon } from "@/components/Icons";

interface DemoAccount {
  userId: string;
  fullName: string;
  email: string;
  binusianCardId: string;
  role: string;
  isActive: boolean;
  nimOrNik: string | null;
  facultyOrUnit: string | null;
}

export default function LoginPage() {
  const router = useRouter();
  const [loginMethod, setLoginMethod] = useState<"sso" | "card">("sso");
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [cardIdInput, setCardIdInput] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [simulateTimeout, setSimulateTimeout] = useState(false);

  const fetchAccounts = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/auth/accounts", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat daftar akun simulasi BINUS SSO.");
      const data = await res.json();
      const list: DemoAccount[] = data.accounts ?? [];
      setAccounts(list);
      if (list.length > 0 && !selectedUserId) {
        setSelectedUserId(list[0].userId);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const redirectByRole = (role: string) => {
    if (role === "Admin") {
      router.push("/admin/records");
    } else {
      router.push("/schedule");
    }
    router.refresh();
  };

  const handleSsoLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/sso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          simulateTimeout,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Autentikasi BINUS SSO gagal.");
        return;
      }
      redirectByRole(data.user.role);
    } catch {
      setAuthError("Koneksi ke BINUS SSO terputus atau timeout. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCardLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCard = cardIdInput.trim();
    if (!cleanCard) {
      setAuthError("Masukkan ID Binusian Card terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ binusianCardId: cleanCard }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Verifikasi Binusian Card gagal.");
        return;
      }
      redirectByRole(data.user.role);
    } catch {
      setAuthError("Terjadi gangguan koneksi saat membaca Binusian Card.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <header className="bg-white text-slate-900 border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/images.png"
              alt="Logo BINUS University"
              width={48}
              height={32}
              className="h-8 w-auto object-contain shrink-0"
            />
            <div>
              <span className="block text-base font-bold tracking-tight text-slate-900">BINUS Sports Hall</span>
              <span className="block text-xs text-slate-500">
                Sports and Multipurpose Hall BINUS @Malang
              </span>
            </div>
          </div>
          <Link
            href="/kiosk"
            className="min-h-[44px] px-4 rounded-md bg-binus-orange text-slate-900 text-sm font-bold inline-flex items-center gap-2 hover:bg-amber-400 transition-colors"
          >
            <TicketCardIcon className="w-4 h-4" />
            <span>Mode Kiosk GOR</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight">
              Reservasi dan Layanan GOR BINUS @Malang
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-500 leading-relaxed">
              Masuk menggunakan akun civitas aktif BINUS @Malang (Mahasiswa, Dosen, Staf, atau Administrator) melalui BINUS SSO maupun tap Binusian Card untuk mengakses jadwal lapangan real-time dan layanan GOR.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-sm text-slate-500">
            <h2 className="font-bold text-slate-900">Ketentuan Operasional</h2>
            <ul className="space-y-1.5 list-disc pl-5">
              <li>Empat lapangan: Basketball, Futsal, Volleyball, dan Badminton Court.</li>
              <li>Jam buka setiap hari pukul 06.00 - 19.00 WIB dengan slot tepat 1 jam.</li>
              <li>Check-in dilakukan di kiosk GOR (tap Binusian Card atau pindai Digital QR Code) maksimal 15 - 20 menit setelah jam mulai.</li>
            </ul>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg shadow-sm p-5 sm:p-7">
          <div className="border-b border-slate-200 pb-4 space-y-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Autentikasi Pengguna
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Pilih metode masuk menggunakan BINUS SSO atau Tap Binusian Card.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="tablist" aria-label="Metode Login">
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === "sso"}
                onClick={() => {
                  setLoginMethod("sso");
                  setAuthError(null);
                }}
                className={`min-h-[44px] px-3 rounded-md border text-xs sm:text-sm font-bold ${
                  loginMethod === "sso"
                    ? "bg-binus-navy text-white border-binus-navy-dark"
                    : "bg-surface text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Login with BINUS SSO
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={loginMethod === "card"}
                onClick={() => {
                  setLoginMethod("card");
                  setAuthError(null);
                }}
                className={`min-h-[44px] px-3 rounded-md border text-xs sm:text-sm font-bold ${
                  loginMethod === "card"
                    ? "bg-binus-navy text-white border-binus-navy-dark"
                    : "bg-surface text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                Tap Binusian Card
              </button>
            </div>
          </div>

          {loading && (
            <div className="mt-5 p-4 rounded-md bg-slate-50 border border-slate-200 text-sm text-slate-700">
              Memuat daftar akun simulasi...
            </div>
          )}

          {!loading && loadError && (
            <div className="mt-5 p-4 rounded-md bg-rose-50 border border-rose-300 text-sm text-rose-900">
              <p className="font-semibold">{loadError}</p>
              <button
                type="button"
                onClick={fetchAccounts}
                className="mt-2 min-h-[44px] px-4 rounded bg-rose-700 text-white text-xs font-semibold"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {!loading && !loadError && loginMethod === "sso" && (
            <form onSubmit={handleSsoLogin} className="mt-5 space-y-5">
              <div>
                <label
                  htmlFor="sso-account-select"
                  className="block text-sm font-semibold text-slate-900 mb-2"
                >
                  Pilih Akun Civitas BINUS @Malang
                </label>
                <select
                  id="sso-account-select"
                  value={selectedUserId}
                  onChange={(e) => {
                    setSelectedUserId(e.target.value);
                    setAuthError(null);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-md border border-slate-300 bg-white text-sm text-slate-900"
                >
                  {accounts.map((acc) => (
                    <option key={acc.userId} value={acc.userId}>
                      [{acc.role}] {acc.fullName} ({acc.nimOrNik || "Admin"}) -{" "}
                      {acc.isActive ? "Aktif" : "Tidak Aktif"}
                    </option>
                  ))}
                </select>
              </div>

              {selectedUserId && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
                  {(() => {
                    const acc = accounts.find((a) => a.userId === selectedUserId);
                    if (!acc) return null;
                    return (
                      <>
                        <p>
                          <span className="font-semibold text-slate-900">Email:</span> {acc.email}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Binusian Card ID:</span>{" "}
                          <code className="font-mono">{acc.binusianCardId}</code>
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Unit / Fakultas:</span>{" "}
                          {acc.facultyOrUnit || "-"}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Status Civitas:</span>{" "}
                          {acc.isActive ? (
                            <span className="font-bold text-emerald-800">Aktif</span>
                          ) : (
                            <span className="font-bold text-rose-800">Non-Aktif (akan ditolak)</span>
                          )}
                        </p>
                      </>
                    );
                  })()}
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <input
                  id="simulate-timeout"
                  type="checkbox"
                  checked={simulateTimeout}
                  onChange={(e) => setSimulateTimeout(e.target.checked)}
                  className="w-5 h-5 rounded border-slate-300 text-binus-navy"
                />
                <label htmlFor="simulate-timeout" className="text-xs text-slate-700">
                  Simulasikan gangguan koneksi / timeout BINUS SSO
                </label>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-900 font-medium"
                >
                  <p>{authError}</p>
                  {simulateTimeout && (
                    <button
                      type="button"
                      onClick={() => {
                        setSimulateTimeout(false);
                        setAuthError(null);
                      }}
                      className="mt-2 min-h-[36px] px-3 rounded bg-rose-700 text-white text-xs font-semibold"
                    >
                      Matikan Simulasi Gangguan & Coba Lagi
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedUserId}
                className="w-full min-h-[48px] px-5 rounded-md bg-binus-navy text-white text-sm font-bold hover:bg-binus-navy-dark disabled:opacity-60"
              >
                {submitting ? "Memverifikasi Akun..." : "Login with BINUS SSO"}
              </button>
            </form>
          )}

          {!loading && !loadError && loginMethod === "card" && (
            <form onSubmit={handleCardLogin} className="mt-5 space-y-5">
              <div>
                <label
                  htmlFor="login-card-id"
                  className="block text-sm font-semibold text-slate-900 mb-2"
                >
                  ID Binusian Card (Simulasi RFID/NFC Reader)
                </label>
                <input
                  id="login-card-id"
                  type="text"
                  value={cardIdInput}
                  onChange={(e) => {
                    setCardIdInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Contoh: BNS-CARD-1001"
                  className="w-full min-h-[44px] px-3 py-2 rounded-md border border-slate-300 bg-white font-mono text-sm text-slate-900"
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500">
                  Tempel Cepat Kartu Contoh:
                </p>
                <div className="flex flex-wrap gap-2">
                  {accounts.map((acc) => (
                    <button
                      key={acc.userId}
                      type="button"
                      onClick={() => {
                        setCardIdInput(acc.binusianCardId);
                        setAuthError(null);
                      }}
                      className="min-h-[40px] px-3 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800"
                    >
                      {acc.role}: {acc.binusianCardId} {!acc.isActive ? "(Non-Aktif)" : ""}
                    </button>
                  ))}
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-900 font-medium"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-5 rounded-md bg-binus-orange text-slate-900 text-sm font-bold hover:bg-amber-400 transition-colors disabled:opacity-60"
              >
                {submitting ? "Membaca Kartu..." : "Masuk dengan Binusian Card"}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
