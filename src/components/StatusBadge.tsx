import React from "react";

const STATUS_STYLE_MAP: Record<string, { classes: string; label: string }> = {
  // Slot status
  Available: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "Available",
  },
  Booked: {
    classes: "bg-sky-50 text-sky-900 border-sky-300",
    label: "Booked",
  },
  Maintenance: {
    classes: "bg-amber-50 text-amber-950 border-amber-400",
    label: "Maintenance",
  },
  Active: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "Active",
  },

  // Reservation status (Keputusan #1)
  PendingValidation: {
    classes: "bg-slate-100 text-slate-800 border-slate-200",
    label: "PendingValidation",
  },
  Confirmed: {
    classes: "bg-blue-50 text-blue-900 border-blue-300",
    label: "Confirmed",
  },
  CheckedIn: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "CheckedIn",
  },
  Completed: {
    classes: "bg-slate-100 text-slate-800 border-slate-200",
    label: "Completed",
  },
  Cancelled: {
    classes: "bg-rose-50 text-rose-900 border-rose-300",
    label: "Cancelled",
  },
  AutoCancelled: {
    classes: "bg-amber-100 text-amber-950 border-amber-400",
    label: "AutoCancelled",
  },

  // EquipmentLoan
  Borrowed: {
    classes: "bg-amber-50 text-amber-950 border-amber-300",
    label: "Borrowed",
  },
  Returned: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "Returned",
  },

  // OpenMatch
  Open: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "Open",
  },
  Full: {
    classes: "bg-blue-50 text-blue-900 border-blue-300",
    label: "Full",
  },
  Closed: {
    classes: "bg-slate-100 text-slate-700 border-slate-200",
    label: "Closed",
  },

  // DamageReport severity & status (Keputusan #4: DB "Med" -> UI "Medium")
  Low: {
    classes: "bg-slate-100 text-slate-800 border-slate-200",
    label: "Low",
  },
  Med: {
    classes: "bg-amber-50 text-amber-950 border-amber-400",
    label: "Medium",
  },
  High: {
    classes: "bg-rose-50 text-rose-900 border-rose-300",
    label: "High",
  },
  InProgress: {
    classes: "bg-blue-50 text-blue-900 border-blue-300",
    label: "InProgress",
  },
  Fixed: {
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
    label: "Fixed",
  },
};

// Label tampilan berbahasa Indonesia yang formal
const LABEL_ID: Record<string, string> = {
  Available: "Tersedia",
  Booked: "Dipesan",
  Maintenance: "Perawatan",
  Active: "Aktif",
  PendingValidation: "Menunggu Validasi",
  Confirmed: "Terkonfirmasi",
  CheckedIn: "Sudah Check-in",
  Completed: "Selesai",
  Cancelled: "Dibatalkan",
  AutoCancelled: "Batal Otomatis",
  Borrowed: "Dipinjam",
  Returned: "Dikembalikan",
  Open: "Terbuka",
  Full: "Penuh",
  Closed: "Ditutup",
  Low: "Rendah",
  Med: "Sedang",
  High: "Tinggi",
  InProgress: "Diproses",
  Fixed: "Selesai Diperbaiki",
};

export function StatusBadge({ status }: { status: string }) {
  const entry = STATUS_STYLE_MAP[status] ?? {
    classes: "bg-slate-100 text-slate-800 border-slate-200",
    label: status,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 rounded-full border text-xs font-semibold ${entry.classes}`}
    >
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {LABEL_ID[status] ?? entry.label}
    </span>
  );
}
