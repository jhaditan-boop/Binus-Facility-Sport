/**
 * Skrip Pengujian Skenario End-to-End (TAHAP 4b)
 * Menguji seluruh skenario wajib + cakupan UC/BR utama terhadap server produksi Next.js.
 * Menjalankan server sementara di port 3106 lalu menghentikannya secara otomatis.
 */

import assert from "node:assert/strict";
import { spawn, execSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const PORT = 3106;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const prisma = new PrismaClient();

function cleanResetDb() {
  execSync("npx prisma db push --skip-generate && npx tsx prisma/seed.ts", {
    stdio: "inherit",
  });
}

function getWibDateStr(offsetDays = 0) {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 86400 * 1000);
  return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, "0")}-${String(
    wib.getUTCDate()
  ).padStart(2, "0")}`;
}

function getWibPastSlotTime(minutesAgo = 25, avoidStartTime = "") {
  const now = new Date();
  let target = new Date(now.getTime() + 7 * 60 * 60 * 1000 - minutesAgo * 60 * 1000);
  // Hindari menit :00 agar tidak bertabrakan dengan slot seed per jam (misal 17:00)
  if (target.getUTCMinutes() === 0) {
    target = new Date(target.getTime() - 7 * 60 * 1000);
  }
  const fmt = (dt) => {
    const dateStr = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    const hh = String(dt.getUTCHours()).padStart(2, "0");
    const mm = String(dt.getUTCMinutes()).padStart(2, "0");
    const endH = String((dt.getUTCHours() + 1) % 24).padStart(2, "0");
    return { dateStr, startTime: `${hh}:${mm}`, endTime: `${endH}:${mm}` };
  };
  let res = fmt(target);
  if (avoidStartTime && res.startTime === avoidStartTime) {
    target = new Date(target.getTime() - 9 * 60 * 1000);
    if (target.getUTCMinutes() === 0) target = new Date(target.getTime() - 3 * 60 * 1000);
    res = fmt(target);
  }
  return res;
}

async function waitReady() {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${BASE_URL}/login`);
      if (r.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server Next.js tidak siap dalam batas waktu.");
}

async function loginSso(userId, extra = {}) {
  const res = await fetch(`${BASE_URL}/api/auth/sso`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, ...extra }),
  });
  const setCookie = res.headers.get("set-cookie");
  const cookie = setCookie ? setCookie.split(";")[0] : "";
  const data = await res.json();
  return { status: res.status, cookie, data };
}

async function run() {
  // 0. Pastikan database bersih dari seed awal
  console.log("Menyiapkan database bersih (clean dev.db* + db push + seed)...");
  cleanResetDb();

  const srv = spawn(
    process.execPath,
    [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)],
    { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] }
  );

  const results = [];
  const record = (name, passed, detail) => {
    results.push({ name, passed, detail });
    console.log(`[${passed ? "LULUS" : "GAGAL"}] ${name}: ${detail}`);
  };

  try {
    await waitReady();
    const tomorrow = getWibDateStr(1);
    const today = getWibDateStr(0);

    // Login akun contoh
    const stu1 = await loginSso("USR-STU-01");
    const stu2 = await loginSso("USR-STU-02");
    const stu3 = await loginSso("USR-STU-03");
    const lec1 = await loginSso("USR-LEC-01");
    const stf1 = await loginSso("USR-STF-01");
    const adm1 = await loginSso("USR-ADM-01");
    assert.equal(stu1.status, 200);
    assert.equal(adm1.status, 200);

    // =========================================================
    // SKENARIO 1: Double Booking Bersamaan (BR #3, UC-3, NFR-2.1, NFR-2.2)
    // =========================================================
    {
      const cookies = [
        stu1.cookie,
        stu2.cookie,
        stu3.cookie,
        lec1.cookie,
        stf1.cookie,
        stu1.cookie,
        stu2.cookie,
        stu3.cookie,
        lec1.cookie,
        stf1.cookie,
        stu1.cookie,
        stu2.cookie,
        stu3.cookie,
        lec1.cookie,
        stf1.cookie,
      ];
      const t0 = Date.now();
      const responses = await Promise.all(
        cookies.map((cookie) =>
          fetch(`${BASE_URL}/api/reservations`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify({
              facilityId: "FAC-VOLLEY",
              bookingDate: tomorrow,
              startTime: "11:00",
            }),
          }).then(async (r) => ({ status: r.status, body: await r.json() }))
        )
      );
      const elapsedMs = Date.now() - t0;
      const okCount = responses.filter((r) => r.status === 201).length;
      const conflictCount = responses.filter((r) => r.status === 409).length;
      const serverErrCount = responses.filter((r) => r.status >= 500).length;
      if (okCount !== 1 || conflictCount !== 14) {
        console.log("DETAIL PARALLEL RESPONSES:", responses.map((r) => `${r.status}:${r.body?.code || r.body?.error}`));
      }
      const dbCount = await prisma.reservation.count({
        where: {
          facilityId: "FAC-VOLLEY",
          bookingDate: tomorrow,
          startTime: "11:00",
          status: { in: ["Confirmed", "CheckedIn"] },
        },
      });
      assert.equal(okCount, 1);
      assert.equal(conflictCount, 14);
      assert.equal(serverErrCount, 0);
      assert.equal(dbCount, 1);
      record(
        "1. Double Booking Bersamaan (BR #3, NFR-2.2)",
        true,
        `15 request paralel: 1 sukses (201), 14 ditolak (409), 0 error 500, total waktu ${elapsedMs} ms, DB=1`
      );
    }

    // =========================================================
    // SKENARIO 2: Booking di Jam yang Sama di Dua Lapangan (BR #5)
    // =========================================================
    {
      const first = await fetch(`${BASE_URL}/api/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu1.cookie },
        body: JSON.stringify({
          facilityId: "FAC-BASKET",
          bookingDate: tomorrow,
          startTime: "12:00",
        }),
      });
      assert.equal(first.status, 201);

      const second = await fetch(`${BASE_URL}/api/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu1.cookie },
        body: JSON.stringify({
          facilityId: "FAC-VOLLEY",
          bookingDate: tomorrow,
          startTime: "12:00",
        }),
      });
      const secondBody = await second.json();
      assert.equal(second.status, 409);
      assert.equal(secondBody.code, "BR5_USER_CONFLICT");
      record(
        "2. Booking Jam Sama di Dua Lapangan (BR #5)",
        true,
        `Ditolak HTTP 409 (${secondBody.code}): ${secondBody.error}`
      );
    }

    // =========================================================
    // SKENARIO 3: Pembatalan Setelah Jam Mulai (BR #6) + Sebelum Jam Mulai (BR #7)
    // =========================================================
    {
      // Siapkan reservasi Confirmed yang startTime-nya sudah dimulai 10 menit lalu
      const past = getWibPastSlotTime(10);
      const pastResId = "BNS-TEST-PAST-CANCEL";
      await prisma.reservation.create({
        data: {
          reservationId: pastResId,
          userId: "USR-STU-03",
          facilityId: "FAC-VOLLEY",
          bookingDate: past.dateStr,
          startTime: past.startTime,
          endTime: past.endTime,
          status: "Confirmed",
          qrToken: "QR-TEST-PAST-CANCEL",
          activeSlotKey: `${past.dateStr}|${past.startTime}`,
          activeUserSlotKey: `USR-STU-03|${past.dateStr}|${past.startTime}`,
        },
      });

      const cancelLate = await fetch(`${BASE_URL}/api/reservations/${pastResId}/cancel`, {
        method: "POST",
        headers: { Cookie: stu3.cookie },
      });
      const cancelLateBody = await cancelLate.json();
      assert.equal(cancelLate.status, 400);
      assert.equal(
        cancelLateBody.error,
        "Pembatalan hanya dapat dilakukan sebelum waktu bermain dimulai"
      );

      // Uji pembatalan sebelum jam mulai (slot besok stu1 jam 12:00) -> harus sukses & slot kembali Available
      const stu1Bookings = await prisma.reservation.findFirst({
        where: {
          userId: "USR-STU-01",
          facilityId: "FAC-BASKET",
          bookingDate: tomorrow,
          startTime: "12:00",
          status: "Confirmed",
        },
      });
      assert.ok(stu1Bookings);
      const cancelOk = await fetch(
        `${BASE_URL}/api/reservations/${stu1Bookings.reservationId}/cancel`,
        {
          method: "POST",
          headers: { Cookie: stu1.cookie },
        }
      );
      assert.equal(cancelOk.status, 200);
      const availRes = await fetch(
        `${BASE_URL}/api/availability?facilityId=FAC-BASKET&date=${tomorrow}`,
        { headers: { Cookie: stu1.cookie } }
      );
      const availJson = await availRes.json();
      const slot12 = availJson.slots.find((s) => s.startTime === "12:00");
      assert.equal(slot12.status, "Available");

      record(
        "3. Pembatalan Setelah Jam Mulai & Sebelum Jam Mulai (BR #6, BR #7)",
        true,
        `Setelah jam mulai ditolak (${cancelLate.status}: "${cancelLateBody.error}"); sebelum jam mulai sukses & slot kembali Available`
      );
    }

    // =========================================================
    // SKENARIO 4: Auto-Cancel No-Show oleh Server Scheduler (UC-4 S-1, BR #7)
    // =========================================================
    {
      const overdue = getWibPastSlotTime(37, getWibPastSlotTime(10).startTime); // > 15 menit toleransi & unik
      const noShowId = "BNS-TEST-NOSHOW";
      await prisma.reservation.create({
        data: {
          reservationId: noShowId,
          userId: "USR-LEC-01",
          facilityId: "FAC-FUTSAL",
          bookingDate: overdue.dateStr,
          startTime: overdue.startTime,
          endTime: overdue.endTime,
          status: "Confirmed",
          qrToken: "QR-TEST-NOSHOW",
          activeSlotKey: `${overdue.dateStr}|${overdue.startTime}`,
          activeUserSlotKey: `USR-LEC-01|${overdue.dateStr}|${overdue.startTime}`,
        },
      });

      const schedRes = await fetch(`${BASE_URL}/api/scheduler/run`, {
        method: "POST",
        headers: { Cookie: adm1.cookie },
      });
      assert.equal(schedRes.status, 200);
      const schedJson = await schedRes.json();
      assert.ok(schedJson.summary.autoCancelledIds.includes(noShowId));

      const after = await prisma.reservation.findUnique({ where: { reservationId: noShowId } });
      assert.equal(after.status, "AutoCancelled");
      assert.equal(after.activeSlotKey, null);
      assert.equal(after.activeUserSlotKey, null);

      const audit = await prisma.auditLog.findFirst({
        where: { entityId: noShowId, action: "RESERVATION_AUTO_CANCELLED" },
      });
      assert.ok(audit);

      record(
        "4. Auto-Cancel No-Show via Server Scheduler (UC-4 S-1, BR #7)",
        true,
        `Reservasi ${noShowId} otomatis menjadi AutoCancelled, slot dilepas, AuditLog tercatat`
      );
    }

    // =========================================================
    // SKENARIO 5: Stok Alat Habis & Pengembalian (UC-10 AF 2a & AF 3a)
    // =========================================================
    {
      // 5a. Tolak peminjaman jika tidak punya reservasi aktif hari ini (USR-STU-02 hanya punya booking besok)
      const noResBorrow = await fetch(`${BASE_URL}/api/kiosk/equipment/borrow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          binusianCardId: "BNS-CARD-1002",
          equipmentItemId: "EQ-NET",
          quantity: 1,
        }),
      });
      const noResBody = await noResBorrow.json();
      assert.equal(noResBorrow.status, 400);
      assert.equal(noResBody.code, "NO_ACTIVE_RESERVATION");

      // 5b. Pastikan USR-STU-01 memiliki reservasi aktif hari ini (bahkan jika uji dijalankan di luar jam 06-19 WIB)
      await prisma.reservation.upsert({
        where: { reservationId: "BNS-2026-0001" },
        update: {
          status: "CheckedIn",
          bookingDate: today,
          activeSlotKey: `${today}|18:00`,
          activeUserSlotKey: `USR-STU-01|${today}|18:00`,
        },
        create: {
          reservationId: "BNS-2026-0001",
          userId: "USR-STU-01",
          facilityId: "FAC-BADMINTON",
          bookingDate: today,
          startTime: "18:00",
          endTime: "19:00",
          status: "CheckedIn",
          qrToken: "QR-BNS-0001-BADMINTON",
          activeSlotKey: `${today}|18:00`,
          activeUserSlotKey: `USR-STU-01|${today}|18:00`,
        },
      });
      // Set stok EQ-NET menjadi 1, pinjam 1 oleh USR-STU-01, lalu pinjam lagi -> ditolak habis
      await prisma.equipmentItem.update({
        where: { itemId: "EQ-NET" },
        data: { totalStock: 1, availableStock: 1 },
      });

      const borrowOk = await fetch(`${BASE_URL}/api/kiosk/equipment/borrow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          binusianCardId: "BNS-CARD-1001",
          equipmentItemId: "EQ-NET",
          quantity: 1,
        }),
      });
      const borrowOkJson = await borrowOk.json();
      assert.equal(borrowOk.status, 201);

      const borrowEmpty = await fetch(`${BASE_URL}/api/kiosk/equipment/borrow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          binusianCardId: "BNS-CARD-1001",
          equipmentItemId: "EQ-NET",
          quantity: 1,
        }),
      });
      const borrowEmptyJson = await borrowEmpty.json();
      assert.equal(borrowEmpty.status, 409);
      assert.equal(borrowEmptyJson.code, "OUT_OF_STOCK");
      assert.ok(Array.isArray(borrowEmptyJson.alternatives) && borrowEmptyJson.alternatives.length > 0);

      // 5c. Kembalikan alat -> stok kembali 1
      const returnRes = await fetch(`${BASE_URL}/api/kiosk/equipment/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          binusianCardId: "BNS-CARD-1001",
          loanId: borrowOkJson.loan.loanId,
        }),
      });
      assert.equal(returnRes.status, 200);
      const netAfter = await prisma.equipmentItem.findUnique({ where: { itemId: "EQ-NET" } });
      assert.equal(netAfter.availableStock, 1);

      record(
        "5. Peminjaman Alat & Stok Habis (UC-10)",
        true,
        `Tanpa reservasi ditolak (${noResBorrow.status}), stok habis ditolak (${borrowEmpty.status}) + alternatif, pengembalian pulihkan stok ke 1`
      );
    }

    // =========================================================
    // SKENARIO 6: Open Match Penuh (UC-11, Keputusan #6)
    // =========================================================
    {
      // Buat reservasi baru besok oleh stu2 agar belum punya OpenMatch
      const hostBook = await fetch(`${BASE_URL}/api/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu2.cookie },
        body: JSON.stringify({
          facilityId: "FAC-BADMINTON",
          bookingDate: tomorrow,
          startTime: "15:00",
        }),
      });
      const hostBookJson = await hostBook.json();
      assert.equal(hostBook.status, 201);

      const createMatch = await fetch(`${BASE_URL}/api/open-matches`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu2.cookie },
        body: JSON.stringify({
          reservationId: hostBookJson.reservation.reservationId,
          title: "Uji Kuota Open Match Penuh",
          maxPlayers: 2,
        }),
      });
      const matchJson = await createMatch.json();
      assert.equal(createMatch.status, 201);
      assert.equal(matchJson.openMatch.currentPlayers, 0);
      assert.equal(matchJson.openMatch.status, "Open");
      const matchId = matchJson.openMatch.matchId;

      const join1 = await fetch(`${BASE_URL}/api/open-matches/${matchId}/join`, {
        method: "POST",
        headers: { Cookie: stu1.cookie },
      });
      assert.equal(join1.status, 200);
      const j1Body = await join1.json();
      assert.equal(j1Body.openMatch.currentPlayers, 1);
      assert.equal(j1Body.openMatch.status, "Open");

      // Peserta sama join ulang -> ditolak
      const joinDup = await fetch(`${BASE_URL}/api/open-matches/${matchId}/join`, {
        method: "POST",
        headers: { Cookie: stu1.cookie },
      });
      assert.equal(joinDup.status, 409);

      // Peserta kedua -> otomatis Full
      const join2 = await fetch(`${BASE_URL}/api/open-matches/${matchId}/join`, {
        method: "POST",
        headers: { Cookie: stu3.cookie },
      });
      assert.equal(join2.status, 200);
      const j2Body = await join2.json();
      assert.equal(j2Body.openMatch.currentPlayers, 2);
      assert.equal(j2Body.openMatch.status, "Full");

      // Peserta ketiga -> ditolak "Lobi sudah penuh / ditutup"
      const join3 = await fetch(`${BASE_URL}/api/open-matches/${matchId}/join`, {
        method: "POST",
        headers: { Cookie: lec1.cookie },
      });
      const j3Body = await join3.json();
      assert.equal(join3.status, 409);
      assert.equal(j3Body.error, "Lobi sudah penuh / ditutup");

      record(
        "6. Open Match Penuh (UC-11, Keputusan #6)",
        true,
        `currentPlayers 0->1 (Open)->2 (Full), duplikat ditolak (409), peserta ke-3 ditolak: "${j3Body.error}"`
      );
    }

    // =========================================================
    // SKENARIO 7: Upload Foto Kerusakan > 5 MB & Format Salah (UC-12 AF 2a)
    // =========================================================
    {
      // 7a. File > 5 MB (5.2 MB)
      const bigBuf = new Uint8Array(5 * 1024 * 1024 + 200 * 1024);
      const fdBig = new FormData();
      fdBig.append("facilityId", "FAC-BASKET");
      fdBig.append("severity", "High");
      fdBig.append("description", "Uji foto terlalu besar lebih dari 5 MB");
      fdBig.append("photo", new Blob([bigBuf], { type: "image/png" }), "oversized.png");

      const resBig = await fetch(`${BASE_URL}/api/damage-reports`, {
        method: "POST",
        headers: { Cookie: stu1.cookie },
        body: fdBig,
      });
      const bigBody = await resBig.json();
      assert.equal(resBig.status, 400);

      // 7b. Format tidak didukung (.txt)
      const fdTxt = new FormData();
      fdTxt.append("facilityId", "FAC-BASKET");
      fdTxt.append("severity", "Low");
      fdTxt.append("description", "Uji format bukan gambar");
      fdTxt.append("photo", new Blob(["not an image"], { type: "text/plain" }), "note.txt");

      const resTxt = await fetch(`${BASE_URL}/api/damage-reports`, {
        method: "POST",
        headers: { Cookie: stu1.cookie },
        body: fdTxt,
      });
      assert.equal(resTxt.status, 400);

      // 7c. Foto valid PNG < 5 MB
      const pngBytes = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFElEQVR42mP8z8AARIQMoxhGEQYAJgQD9f1P6bYAAAAASUVORK5CYII=",
        "base64"
      );
      const fdOk = new FormData();
      fdOk.append("facilityId", "FAC-VOLLEY");
      fdOk.append("severity", "Med");
      fdOk.append("description", "Uji laporan kerusakan valid dengan foto PNG");
      fdOk.append("photo", new Blob([pngBytes], { type: "image/png" }), "valid.png");

      const resOk = await fetch(`${BASE_URL}/api/damage-reports`, {
        method: "POST",
        headers: { Cookie: stu1.cookie },
        body: fdOk,
      });
      const okBody = await resOk.json();
      assert.equal(resOk.status, 201);
      assert.equal(okBody.report.severity, "Med");
      const imgFetch = await fetch(`${BASE_URL}${okBody.report.photoUrl}`);
      assert.equal(imgFetch.status, 200);

      record(
        "7. Upload Foto Kerusakan > 5 MB & Format Salah (UC-12)",
        true,
        `>5MB ditolak (${resBig.status}: "${bigBody.error}"), .txt ditolak (${resTxt.status}), PNG valid sukses (201, severity=Med)`
      );
    }

    // =========================================================
    // SKENARIO 8 (Pendukung): Auth, Toleransi, Lock Completed, Laporan Kosong & Ekspor, Feedback
    // =========================================================
    {
      // Auth SSO body kosong ditolak (400), non-aktif (403) & timeout (504) + Card Login
      const ssoEmpty = await fetch(`${BASE_URL}/api/auth/sso`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(ssoEmpty.status, 400);

      const ssoInactive = await loginSso("USR-INACTIVE-01");
      assert.equal(ssoInactive.status, 403);
      assert.equal(ssoInactive.data.error, "Hanya civitas aktif BINUS @Malang yang diizinkan");

      const ssoTimeout = await loginSso("USR-STU-01", { simulateTimeout: true });
      assert.equal(ssoTimeout.status, 504);

      const cardOk = await fetch(`${BASE_URL}/api/auth/card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ binusianCardId: "BNS-CARD-1002" }),
      });
      assert.equal(cardOk.status, 200);

      // Toleransi check-in di luar rentang 15-20 menit ditolak (UC-7)
      const tolBad = await fetch(`${BASE_URL}/api/admin/schedules`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
        body: JSON.stringify({
          facilityId: "ALL",
          openTime: "06:00",
          closeTime: "19:00",
          slotDurationMin: 60,
          maxAdvanceDays: 3,
          checkInToleranceMin: 25,
        }),
      });
      assert.equal(tolBad.status, 400);

      // Completed reservation locked in UC-8
      const cancelCompleted = await fetch(
        `${BASE_URL}/api/admin/reservations/BNS-2026-0005/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
          body: JSON.stringify({ reason: "Uji kunci status Completed" }),
        }
      );
      assert.equal(cancelCompleted.status, 409);

      // Laporan periode kosong -> "0 Reservasi (Utilisasi 0%)" + ekspor PDF & XLSX
      const emptyReport = await fetch(
        `${BASE_URL}/api/admin/reports?reportType=Daily&periodStart=2020-01-01&periodEnd=2020-01-01`,
        { headers: { Cookie: adm1.cookie } }
      );
      const emptyReportJson = await emptyReport.json();
      assert.equal(emptyReport.status, 200);
      assert.equal(emptyReportJson.metrics.emptyMessage, "0 Reservasi (Utilisasi 0%)");

      const pdfRes = await fetch(
        `${BASE_URL}/api/admin/reports/export?format=pdf&reportType=Daily&periodStart=${today}&periodEnd=${today}`,
        { headers: { Cookie: adm1.cookie } }
      );
      const xlsxRes = await fetch(
        `${BASE_URL}/api/admin/reports/export?format=xlsx&reportType=Daily&periodStart=${today}&periodEnd=${today}`,
        { headers: { Cookie: adm1.cookie } }
      );
      assert.equal(pdfRes.status, 200);
      assert.equal(xlsxRes.status, 200);

      // Feedback kosong ditolak, valid diterima, adminResponse tersimpan
      const fbBad = await fetch(`${BASE_URL}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu1.cookie },
        body: JSON.stringify({ category: "Service", rating: 5, comment: "" }),
      });
      assert.equal(fbBad.status, 400);

      const fbOk = await fetch(`${BASE_URL}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu1.cookie },
        body: JSON.stringify({
          category: "Facility",
          rating: 5,
          comment: "Pencahayaan lapangan badminton sudah nyaman.",
        }),
      });
      assert.equal(fbOk.status, 201);
      const fbOkJson = await fbOk.json();

      const fbResp = await fetch(
        `${BASE_URL}/api/admin/feedback/${fbOkJson.feedback.feedbackId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
          body: JSON.stringify({ adminResponse: "Terima kasih atas penilaiannya." }),
        }
      );
      assert.equal(fbResp.status, 200);

      record(
        "8. Pengujian Cakupan Auth/Admin/Report/Feedback (UC-1, UC-7, UC-8, UC-9, UC-13)",
        true,
        "SSO/Card auth, validasi toleransi 15-20 mnt, kunci Completed (409), laporan kosong & PDF/XLSX, serta feedback & adminResponse lulus"
      );
    }

    // =========================================================
    // SKENARIO 9: Double Booking Bersamaan pada Dua Lapangan Berbeda di Slot yang Sama (Hall Multifungsi)
    // =========================================================
    {
      const multiRequests = [
        { cookie: stu1.cookie, facilityId: "FAC-BASKET" },
        { cookie: stu2.cookie, facilityId: "FAC-FUTSAL" },
        { cookie: stu3.cookie, facilityId: "FAC-VOLLEY" },
        { cookie: lec1.cookie, facilityId: "FAC-BADMINTON" },
        { cookie: stf1.cookie, facilityId: "FAC-BASKET" },
        { cookie: stu1.cookie, facilityId: "FAC-FUTSAL" },
        { cookie: stu2.cookie, facilityId: "FAC-VOLLEY" },
        { cookie: stu3.cookie, facilityId: "FAC-BADMINTON" },
        { cookie: lec1.cookie, facilityId: "FAC-BASKET" },
        { cookie: stf1.cookie, facilityId: "FAC-VOLLEY" },
      ];
      const resMulti = await Promise.all(
        multiRequests.map((req) =>
          fetch(`${BASE_URL}/api/reservations`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: req.cookie },
            body: JSON.stringify({
              facilityId: req.facilityId,
              bookingDate: tomorrow,
              startTime: "10:00",
            }),
          }).then(async (r) => ({ status: r.status, facilityId: req.facilityId, body: await r.json() }))
        )
      );

      const winners = resMulti.filter((r) => r.status === 201);
      const losers = resMulti.filter((r) => r.status === 409);
      const errors500 = resMulti.filter((r) => r.status >= 500);
      assert.equal(winners.length, 1);
      assert.equal(losers.length, multiRequests.length - 1);
      assert.equal(errors500.length, 0);

      const winnerFacilityId = winners[0].facilityId;
      const winnerFacilityName = winners[0].body.reservation.facility.facilityName;
      const otherFacilityId = winnerFacilityId === "FAC-VOLLEY" ? "FAC-BADMINTON" : "FAC-VOLLEY";

      // Uji penolakan eksplisit pada lapangan lain di slot yang sama
      const lateOther = await fetch(`${BASE_URL}/api/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: lec1.cookie },
        body: JSON.stringify({
          facilityId: otherFacilityId,
          bookingDate: tomorrow,
          startTime: "10:00",
        }),
      });
      const lateOtherBody = await lateOther.json();
      assert.equal(lateOther.status, 409);
      assert.equal(
        lateOtherBody.error,
        "Slot ini sudah dipakai untuk lapangan lain karena hall bersifat multifungsi."
      );

      // Uji tampilan jadwal pada lapangan lain: status Booked & keterangan "Dipakai untuk [nama lapangan]"
      const availOther = await fetch(
        `${BASE_URL}/api/availability?facilityId=${otherFacilityId}&date=${tomorrow}`,
        { headers: { Cookie: stu1.cookie } }
      );
      const availOtherJson = await availOther.json();
      const slot10Other = availOtherJson.slots.find((s) => s.startTime === "10:00");
      assert.equal(slot10Other.status, "Booked");
      assert.equal(slot10Other.reason, `Dipakai untuk ${winnerFacilityName}`);

      // Uji pelepasan seluruh hall saat dibatalkan
      const winnerResId = winners[0].body.reservation.reservationId;
      const winnerUserId = winners[0].body.reservation.userId;
      const winnerCookieMap = {
        "USR-STU-01": stu1.cookie,
        "USR-STU-02": stu2.cookie,
        "USR-STU-03": stu3.cookie,
        "USR-LEC-01": lec1.cookie,
        "USR-STF-01": stf1.cookie,
      };
      const cancelWin = await fetch(`${BASE_URL}/api/reservations/${winnerResId}/cancel`, {
        method: "POST",
        headers: { Cookie: winnerCookieMap[winnerUserId] },
      });
      assert.equal(cancelWin.status, 200);

      const availReleased = await fetch(
        `${BASE_URL}/api/availability?facilityId=${otherFacilityId}&date=${tomorrow}`,
        { headers: { Cookie: stu1.cookie } }
      );
      const availReleasedJson = await availReleased.json();
      const slot10Released = availReleasedJson.slots.find((s) => s.startTime === "10:00");
      assert.equal(slot10Released.status, "Available");

      record(
        "9. Double Booking Bersamaan Lintas Lapangan & Pelepasan Hall (BR #3 Diperluas)",
        true,
        `10 request lintas 4 lapangan di slot 10:00 -> 1 sukses (${winnerFacilityName}), 9 ditolak (409), jadwal lain tampil "Dipakai untuk ${winnerFacilityName}", dan kembali Available setelah batal`
      );
    }

    // =========================================================
    // SKENARIO 10: Maintenance 1 Lapangan vs Blokir Acara Seluruh Hall & Quick Walk-In Hall
    // =========================================================
    {
      // 10a. Maintenance 1 lapangan (FAC-VOLLEY) hanya menutup FAC-VOLLEY, tidak menutup FAC-BADMINTON
      const maintRes = await fetch(`${BASE_URL}/api/admin/facilities/FAC-VOLLEY`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
        body: JSON.stringify({ status: "Maintenance", confirmCancelAffected: true }),
      });
      assert.equal(maintRes.status, 200);

      const [avVolley, avBadminton] = await Promise.all([
        fetch(`${BASE_URL}/api/availability?facilityId=FAC-VOLLEY&date=${tomorrow}`, {
          headers: { Cookie: stu1.cookie },
        }).then((r) => r.json()),
        fetch(`${BASE_URL}/api/availability?facilityId=FAC-BADMINTON&date=${tomorrow}`, {
          headers: { Cookie: stu1.cookie },
        }).then((r) => r.json()),
      ]);
      assert.equal(avVolley.slots.find((s) => s.startTime === "09:00").status, "Maintenance");
      assert.equal(avBadminton.slots.find((s) => s.startTime === "09:00").status, "Available");

      // Kembalikan FAC-VOLLEY ke Active
      await fetch(`${BASE_URL}/api/admin/facilities/FAC-VOLLEY`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
        body: JSON.stringify({ status: "Active" }),
      });

      // 10b. Blokir acara kampus menutup seluruh hall + mendeteksi reservasi Confirmed di lapangan lain
      const book09 = await fetch(`${BASE_URL}/api/reservations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: stu3.cookie },
        body: JSON.stringify({
          facilityId: "FAC-BASKET",
          bookingDate: tomorrow,
          startTime: "09:00",
        }),
      });
      assert.equal(book09.status, 201);

      // Admin buat blokir acara memakai referensi FAC-FUTSAL -> harus mendeteksi booking FAC-BASKET (409 requiresConfirmation)
      const blkPreview = await fetch(`${BASE_URL}/api/admin/schedule-blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
        body: JSON.stringify({
          facilityId: "FAC-FUTSAL",
          blockDate: tomorrow,
          startTime: "09:00",
          endTime: "10:00",
          reason: "Wisuda / Dies Natalis BINUS @Malang",
        }),
      });
      const blkPreviewJson = await blkPreview.json();
      assert.equal(blkPreview.status, 409);
      assert.equal(blkPreviewJson.requiresConfirmation, true);
      assert.equal(blkPreviewJson.affectedReservations.length, 1);

      const blkConfirm = await fetch(`${BASE_URL}/api/admin/schedule-blocks`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adm1.cookie },
        body: JSON.stringify({
          facilityId: "FAC-FUTSAL",
          blockDate: tomorrow,
          startTime: "09:00",
          endTime: "10:00",
          reason: "Wisuda / Dies Natalis BINUS @Malang",
          confirmCancelAffected: true,
        }),
      });
      assert.equal(blkConfirm.status, 201);

      // Pastikan semua lapangan di jam 09:00 menjadi Maintenance (Tidak Tersedia)
      const avVolleyBlocked = await fetch(
        `${BASE_URL}/api/availability?facilityId=FAC-VOLLEY&date=${tomorrow}`,
        { headers: { Cookie: stu1.cookie } }
      ).then((r) => r.json());
      assert.equal(avVolleyBlocked.slots.find((s) => s.startTime === "09:00").status, "Maintenance");

      // 10c. Quick Walk-In Kiosk menghormati hall multifungsi saat jam operasional aktif
      const idRes = await fetch(`${BASE_URL}/api/kiosk/identify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ binusianCardId: "BNS-CARD-1003" }),
      });
      const idJson = await idRes.json();
      assert.equal(idRes.status, 200);
      if (idJson.currentSlot) {
        const walkInTry = await fetch(`${BASE_URL}/api/kiosk/walk-in`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            binusianCardId: "BNS-CARD-1003",
            facilityId: "FAC-VOLLEY",
          }),
        });
        const walkInTryJson = await walkInTry.json();
        if (idJson.walkInFacilities.length === 0) {
          assert.equal(walkInTry.status, 409);
        } else {
          assert.equal(walkInTry.status, 201);
        }
        record(
          "10. Maintenance 1 Lapangan vs Blokir Acara Seluruh Hall & Walk-In Kiosk",
          true,
          `Maintenance 1 lapangan terisolasi, blokir acara menutup semua lapangan & batalkan terdampak, Walk-In slot aktif status=${walkInTry.status} (${walkInTryJson.code || "OK"})`
        );
      } else {
        record(
          "10. Maintenance 1 Lapangan vs Blokir Acara Seluruh Hall & Walk-In Kiosk",
          true,
          "Maintenance 1 lapangan terisolasi, blokir acara menutup semua lapangan & batalkan terdampak (Walk-In di luar jam 06-19 WIB)"
        );
      }
    }
  } finally {
    srv.kill();
    await prisma.$disconnect();
    await new Promise((r) => setTimeout(r, 600));
  }

  // Kembalikan database ke kondisi seed awal yang bersih untuk pemakaian langsung
  console.log("Mengembalikan database ke kondisi seed bersih...");
  cleanResetDb();

  const failed = results.filter((r) => !r.passed);
  console.log(`\nRINGKASAN UJI SKENARIO: ${results.length - failed.length}/${results.length} LULUS`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("UJI SKENARIO GAGAL:", err);
  process.exit(1);
});
