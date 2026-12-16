import React from "react";

interface IconProps {
  className?: string;
}

// Ikon SVG khusus domain Sports Hall (R-04: bukan set ikon generik atau emoji)

export function CalendarSlotIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" strokeLinecap="round" />
      <rect x="7" y="13" width="4" height="3.5" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TicketCardIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M7 10h6M7 14h4" strokeLinecap="round" />
      <rect x="15.5" y="9.5" width="3" height="5" rx="0.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CourtPlayersIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <circle cx="9" cy="8" r="2.8" />
      <path d="M4.2 18.5c.6-2.7 2.5-4 4.8-4s4.2 1.3 4.8 4" strokeLinecap="round" />
      <circle cx="16.8" cy="9.2" r="2.2" />
      <path d="M15.2 14.8c2 .3 3.6 1.5 4.1 3.7" strokeLinecap="round" />
    </svg>
  );
}

export function WrenchAlertIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <path d="M12 3.5L2.8 19.5h18.4L12 3.5z" strokeLinejoin="round" />
      <path d="M12 9.5v4.5M12 16.8v.4" strokeLinecap="round" strokeWidth="2.2" />
    </svg>
  );
}

export function FeedbackNoteIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v8.5a2.5 2.5 0 01-2.5 2.5H9l-4.5 3.5v-3.5H6.5" strokeLinejoin="round" />
      <path d="M8 8.5h8M8 12h5" strokeLinecap="round" />
    </svg>
  );
}

export function BellIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <path d="M6.5 10a5.5 5.5 0 1111 0c0 4.2 1.5 5.8 2 6.5H4.5c.5-.7 2-2.3 2-6.5z" strokeLinejoin="round" />
      <path d="M10 19a2 2 0 004 0" strokeLinecap="round" />
    </svg>
  );
}

export function QrMatrixIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1" />
      <rect x="14" y="3.5" width="6.5" height="6.5" rx="1" />
      <rect x="3.5" y="14" width="6.5" height="6.5" rx="1" />
      <path d="M14 14h2.5v2.5H14zM18.5 14H20.5v6.5h-2M14 18.5h2.5V20.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MenuBarsIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

export function CloseIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}

export function ReportChartIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
      <path d="M4 19.5h16" strokeLinecap="round" />
      <rect x="6" y="11" width="3" height="6" rx="0.6" />
      <rect x="10.5" y="7" width="3" height="10" rx="0.6" />
      <rect x="15" y="4.5" width="3" height="12.5" rx="0.6" />
    </svg>
  );
}
