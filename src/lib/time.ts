// Utilitas tanggal & waktu khusus WIB (Asia/Jakarta, UTC+7)

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export function getWibNow(reference: Date = new Date()): Date {
  return new Date(reference.getTime() + WIB_OFFSET_MS);
}

export function formatWibDate(reference: Date = new Date()): string {
  const wib = getWibNow(reference);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToWibDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getWibDayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return DAY_NAMES[dt.getUTCDay()];
}

export function formatWibTime(reference: Date = new Date()): string {
  const wib = getWibNow(reference);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Mengubah tanggal YYYY-MM-DD dan jam HH:MM WIB menjadi epoch UTC milidetik yang akurat.
 */
export function parseWibDateTimeMs(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - WIB_OFFSET_MS;
}

export function diffDaysWib(fromDateStr: string, toDateStr: string): number {
  const [y1, m1, d1] = fromDateStr.split("-").map(Number);
  const [y2, m2, d2] = toDateStr.split("-").map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86400000);
}

export interface TimeSlotDefinition {
  startTime: string;
  endTime: string;
  label: string;
}

/**
 * Menghasilkan slot tepat 1 jam (default 06:00-19:00 = 13 slot, BR #2).
 */
export function generateTimeSlots(
  openTime = "06:00",
  closeTime = "19:00",
  slotDurationMin = 60
): TimeSlotDefinition[] {
  const [openH, openM] = openTime.split(":").map(Number);
  const [closeH, closeM] = closeTime.split(":").map(Number);
  let cur = openH * 60 + openM;
  const end = closeH * 60 + closeM;
  const step = slotDurationMin > 0 ? slotDurationMin : 60;

  const slots: TimeSlotDefinition[] = [];
  while (cur + step <= end) {
    const sH = String(Math.floor(cur / 60)).padStart(2, "0");
    const sM = String(cur % 60).padStart(2, "0");
    const next = cur + step;
    const eH = String(Math.floor(next / 60)).padStart(2, "0");
    const eM = String(next % 60).padStart(2, "0");
    const startTime = `${sH}:${sM}`;
    const endTime = `${eH}:${eM}`;
    slots.push({
      startTime,
      endTime,
      label: `${startTime} - ${endTime} WIB`,
    });
    cur = next;
  }
  return slots;
}

/**
 * Jendela Check-In (UC-4): 15 menit sebelum startTime hingga checkInToleranceMin sesudah startTime.
 */
export function isWithinCheckInWindow(
  bookingDate: string,
  startTime: string,
  toleranceMin: number,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  const startMs = parseWibDateTimeMs(bookingDate, startTime);
  const earliestMs = startMs - 15 * 60 * 1000;
  const latestMs = startMs + toleranceMin * 60 * 1000;
  const nowMs = now.getTime();

  if (nowMs < earliestMs) {
    return {
      allowed: false,
      reason: `Check-in baru dibuka 15 menit sebelum jadwal (${startTime} WIB).`,
    };
  }
  if (nowMs > latestMs) {
    return {
      allowed: false,
      reason: `Batas toleransi check-in (${toleranceMin} menit setelah jam mulai) sudah terlewat.`,
    };
  }
  return { allowed: true };
}

/**
 * Memeriksa apakah dua rentang jam HH:MM [startA, endA) dan [startB, endB) saling bertumpuk.
 */
export function intervalsOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA < endB && startB < endA;
}

/**
 * Mengembalikan slot jam berjalan pada hari ini untuk fitur Quick Walk-In Booking di kiosk.
 */
export function getCurrentOperatingSlot(
  openTime = "06:00",
  closeTime = "19:00",
  slotDurationMin = 60,
  now: Date = new Date()
): TimeSlotDefinition | null {
  const wib = getWibNow(now);
  const curMin = wib.getUTCHours() * 60 + wib.getUTCMinutes();
  const slots = generateTimeSlots(openTime, closeTime, slotDurationMin);
  for (const slot of slots) {
    const [sH, sM] = slot.startTime.split(":").map(Number);
    const [eH, eM] = slot.endTime.split(":").map(Number);
    const startMin = sH * 60 + sM;
    const endMin = eH * 60 + eM;
    if (curMin >= startMin && curMin < endMin) {
      return slot;
    }
  }
  return null;
}
