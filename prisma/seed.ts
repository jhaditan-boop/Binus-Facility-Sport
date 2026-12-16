import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function getWibDateStr(offsetDays = 0): string {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 86400 * 1000;
  const d = new Date(wibMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getWibHour(): number {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wib.getUTCHours();
}

function ensureSampleDamagePhoto(): string {
  const uploadDir = path.join(process.cwd(), "uploads", "damage");
  fs.mkdirSync(uploadDir, { recursive: true });
  const target = path.join(uploadDir, "sample-net-damage.png");
  // Minimal valid 1x1 PNG file (orange warning pixel) so sample DamageReport displays real image
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFElEQVR42mP8z8AARIQMoxhGEQYAJgQD9f1P6bYAAAAASUVORK5CYII=";
  fs.writeFileSync(target, Buffer.from(pngBase64, "base64"));
  return "/api/uploads/damage/sample-net-damage.png";
}

async function main() {
  const samplePhotoUrl = ensureSampleDamagePhoto();
  const today = getWibDateStr(0);
  const tomorrow = getWibDateStr(1);
  const dayAfter = getWibDateStr(2);
  const yesterday = getWibDateStr(-1);
  const wibHour = getWibHour();
  // Choose a current/upcoming hour slot for today so kiosk & booking scenarios are immediately testable
  const activeHour = Math.min(Math.max(wibHour, 8), 17);
  const nextHour = Math.min(activeHour + 1, 18);
  const fmtSlot = (h: number) => `${String(h).padStart(2, "0")}:00`;

  // 1. Seed Users (Student, Lecturer, Staff, Admin, + Non-Active User)
  const usersData = [
    {
      userId: "USR-STU-01",
      fullName: "Alvis Obeddito",
      email: "alvis.obeddito@binus.ac.id",
      binusianCardId: "BNS-CARD-1001",
      role: "Student",
      isActive: true,
      nimOrNik: "3002915570",
      facultyOrUnit: "School of Computer Science (BINUS @Malang)",
    },
    {
      userId: "USR-STU-02",
      fullName: "Joe Haditan",
      email: "joe.haditan@binus.ac.id",
      binusianCardId: "BNS-CARD-1002",
      role: "Student",
      isActive: true,
      nimOrNik: "3002905286",
      facultyOrUnit: "School of Computer Science (BINUS @Malang)",
    },
    {
      userId: "USR-STU-03",
      fullName: "Keefe Jasver Ortwin",
      email: "keefe.ortwin@binus.ac.id",
      binusianCardId: "BNS-CARD-1003",
      role: "Student",
      isActive: true,
      nimOrNik: "3002807433",
      facultyOrUnit: "School of Computer Science (BINUS @Malang)",
    },
    {
      userId: "USR-STU-04",
      fullName: "Muhammad Rifa Firdaus",
      email: "muhammad.firdaus@binus.ac.id",
      binusianCardId: "BNS-CARD-1004",
      role: "Student",
      isActive: true,
      nimOrNik: "3002901722",
      facultyOrUnit: "School of Computer Science (BINUS @Malang)",
    },
    {
      userId: "USR-LEC-01",
      fullName: "Dr. Rina Kusuma, S.Kom., M.T.",
      email: "rina.kusuma@binus.ac.id",
      binusianCardId: "BNS-CARD-2001",
      role: "Lecturer",
      isActive: true,
      nimOrNik: "D6101",
      facultyOrUnit: "Computer Science Faculty",
    },
    {
      userId: "USR-STF-01",
      fullName: "Budi Santoso",
      email: "budi.santoso@binus.ac.id",
      binusianCardId: "BNS-CARD-3001",
      role: "Staff",
      isActive: true,
      nimOrNik: "S3201",
      facultyOrUnit: "Student Club & Activity Center",
    },
    {
      userId: "USR-INACTIVE-01",
      fullName: "Alumni Nonaktif (Simulasi Tolak)",
      email: "nonaktif.alumni@binus.ac.id",
      binusianCardId: "BNS-CARD-9999",
      role: "Student",
      isActive: false,
      nimOrNik: "2501999999",
      facultyOrUnit: "Alumni / Non-Active",
    },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { userId: u.userId },
      update: {
        fullName: u.fullName,
        email: u.email,
        binusianCardId: u.binusianCardId,
        role: u.role,
        isActive: u.isActive,
      },
      create: {
        userId: u.userId,
        fullName: u.fullName,
        email: u.email,
        binusianCardId: u.binusianCardId,
        role: u.role,
        isActive: u.isActive,
      },
    });
    await prisma.registeredUser.upsert({
      where: { userId: u.userId },
      update: {
        nimOrNik: u.nimOrNik,
        facultyOrUnit: u.facultyOrUnit,
      },
      create: {
        userId: u.userId,
        nimOrNik: u.nimOrNik,
        facultyOrUnit: u.facultyOrUnit,
        activeBookingCount: 0,
      },
    });
  }

  // Administrator
  await prisma.user.upsert({
    where: { userId: "USR-ADM-01" },
    update: {
      fullName: "Hendra Wijaya (Admin GOR)",
      email: "admin.gor@binus.ac.id",
      binusianCardId: "BNS-CARD-9001",
      role: "Admin",
      isActive: true,
    },
    create: {
      userId: "USR-ADM-01",
      fullName: "Hendra Wijaya (Admin GOR)",
      email: "admin.gor@binus.ac.id",
      binusianCardId: "BNS-CARD-9001",
      role: "Admin",
      isActive: true,
    },
  });

  await prisma.administrator.upsert({
    where: { userId: "USR-ADM-01" },
    update: {
      adminLevel: "Senior Facility Admin",
      assignedUnit: "Unit Facility Management & Student Affairs",
    },
    create: {
      userId: "USR-ADM-01",
      adminLevel: "Senior Facility Admin",
      assignedUnit: "Unit Facility Management & Student Affairs",
    },
  });

  // 2. Seed 4 Sports Facilities (BR #1)
  const facilities = [
    {
      facilityId: "FAC-BASKET",
      facilityName: "Basketball Court",
      sportType: "Basketball",
      locationArea: "Sports and Multipurpose Hall - Zona A",
      status: "Active",
    },
    {
      facilityId: "FAC-FUTSAL",
      facilityName: "Futsal Court",
      sportType: "Futsal",
      locationArea: "Sports and Multipurpose Hall - Zona B",
      status: "Active",
    },
    {
      facilityId: "FAC-VOLLEY",
      facilityName: "Volleyball Court",
      sportType: "Volleyball",
      locationArea: "Sports and Multipurpose Hall - Zona C",
      status: "Active",
    },
    {
      facilityId: "FAC-BADMINTON",
      facilityName: "Badminton Court",
      sportType: "Badminton",
      locationArea: "Sports and Multipurpose Hall - Zona D",
      status: "Active",
    },
  ];

  const days = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];

  for (const fac of facilities) {
    await prisma.sportsFacility.upsert({
      where: { facilityId: fac.facilityId },
      update: fac,
      create: fac,
    });
    for (const day of days) {
      const scheduleId = `SCH-${fac.facilityId}-${day.toUpperCase()}`;
      await prisma.operatingSchedule.upsert({
        where: { scheduleId },
        update: {
          openTime: "06:00",
          closeTime: "19:00",
          slotDurationMin: 60,
          maxAdvanceDays: 3,
          checkInToleranceMin: 15,
        },
        create: {
          scheduleId,
          facilityId: fac.facilityId,
          dayOfWeek: day,
          openTime: "06:00",
          closeTime: "19:00",
          slotDurationMin: 60,
          maxAdvanceDays: 3,
          checkInToleranceMin: 15,
        },
      });
    }
  }

  // 3. Seed Equipment Items (Ball, Shuttle, Net)
  const equipments = [
    {
      itemId: "EQ-BASKETBALL",
      itemName: "Bola Basket",
      category: "Ball",
      totalStock: 6,
      availableStock: 5,
    },
    {
      itemId: "EQ-FUTSAL",
      itemName: "Bola Futsal",
      category: "Ball",
      totalStock: 6,
      availableStock: 6,
    },
    {
      itemId: "EQ-SHUTTLE",
      itemName: "Kok Badminton (Slop)",
      category: "Shuttle",
      totalStock: 10,
      availableStock: 10,
    },
    {
      itemId: "EQ-NET",
      itemName: "Net Badminton / Voli",
      category: "Net",
      totalStock: 4,
      availableStock: 4,
    },
  ];

  for (const eq of equipments) {
    await prisma.equipmentItem.upsert({
      where: { itemId: eq.itemId },
      update: eq,
      create: eq,
    });
  }

  // 4. Clean & Re-seed transactional sample data (idempotent reset of sample IDs)
  await prisma.openMatchParticipant.deleteMany({});
  await prisma.openMatch.deleteMany({});
  await prisma.equipmentLoan.deleteMany({});
  await prisma.checkInRecord.deleteMany({});
  await prisma.reservation.deleteMany({});
  await prisma.scheduleBlock.deleteMany({});
  await prisma.damageReport.deleteMany({});
  await prisma.facilityFeedback.deleteMany({});
  await prisma.reservationReport.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.auditLog.deleteMany({});

  // Sample Reservations across all 5 active/historical statuses
  // RES-001: Confirmed today (upcoming/current slot, ready for kiosk check-in / cancel / Open Match)
  const res1Start = fmtSlot(nextHour);
  const res1End = fmtSlot(nextHour + 1);
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0001",
      userId: "USR-STU-01",
      facilityId: "FAC-BADMINTON",
      bookingDate: today,
      startTime: res1Start,
      endTime: res1End,
      status: "Confirmed",
      qrToken: "QR-BNS-0001-BADMINTON",
      activeSlotKey: `${today}|${res1Start}`,
      activeUserSlotKey: `USR-STU-01|${today}|${res1Start}`,
    },
  });

  // RES-002: Confirmed tomorrow for Open Match (Open)
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0002",
      userId: "USR-STU-02",
      facilityId: "FAC-FUTSAL",
      bookingDate: tomorrow,
      startTime: "16:00",
      endTime: "17:00",
      status: "Confirmed",
      qrToken: "QR-BNS-0002-FUTSAL",
      activeSlotKey: `${tomorrow}|16:00`,
      activeUserSlotKey: `USR-STU-02|${tomorrow}|16:00`,
    },
  });

  // RES-003: Confirmed dayAfter for Open Match (Full)
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0003",
      userId: "USR-LEC-01",
      facilityId: "FAC-BADMINTON",
      bookingDate: dayAfter,
      startTime: "17:00",
      endTime: "18:00",
      status: "Confirmed",
      qrToken: "QR-BNS-0003-BADMINTON",
      activeSlotKey: `${dayAfter}|17:00`,
      activeUserSlotKey: `USR-LEC-01|${dayAfter}|17:00`,
    },
  });

  // RES-004: CheckedIn today (active hour) with CheckInRecord & Borrowed EquipmentLoan
  const res4Start = fmtSlot(activeHour);
  const res4End = fmtSlot(activeHour + 1);
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0004",
      userId: "USR-STF-01",
      facilityId: "FAC-BASKET",
      bookingDate: today,
      startTime: res4Start,
      endTime: res4End,
      status: "CheckedIn",
      qrToken: "QR-BNS-0004-BASKET",
      activeSlotKey: `${today}|${res4Start}`,
      activeUserSlotKey: `USR-STF-01|${today}|${res4Start}`,
    },
  });

  await prisma.checkInRecord.create({
    data: {
      checkInId: "CHK-2026-0001",
      reservationId: "BNS-2026-0004",
      method: "BinusianCard",
      kioskTerminalId: "KIOSK-GOR-01",
      isValid: true,
    },
  });

  await prisma.equipmentLoan.create({
    data: {
      loanId: "LN-2026-0001",
      reservationId: "BNS-2026-0004",
      equipmentItemId: "EQ-BASKETBALL",
      itemName: "Bola Basket",
      quantity: 1,
      status: "Borrowed",
    },
  });

  // RES-005: Completed yesterday (with CheckInRecord & Returned EquipmentLoan)
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0005",
      userId: "USR-STU-01",
      facilityId: "FAC-FUTSAL",
      bookingDate: yesterday,
      startTime: "15:00",
      endTime: "16:00",
      status: "Completed",
      qrToken: "QR-BNS-0005-FUTSAL",
      activeSlotKey: null,
      activeUserSlotKey: null,
    },
  });

  await prisma.checkInRecord.create({
    data: {
      checkInId: "CHK-2026-0002",
      reservationId: "BNS-2026-0005",
      method: "QR",
      kioskTerminalId: "KIOSK-GOR-01",
      isValid: true,
    },
  });

  await prisma.equipmentLoan.create({
    data: {
      loanId: "LN-2026-0002",
      reservationId: "BNS-2026-0005",
      equipmentItemId: "EQ-FUTSAL",
      itemName: "Bola Futsal",
      quantity: 1,
      returnedAt: new Date(),
      status: "Returned",
    },
  });

  // RES-006: Cancelled yesterday
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0006",
      userId: "USR-STU-03",
      facilityId: "FAC-VOLLEY",
      bookingDate: yesterday,
      startTime: "10:00",
      endTime: "11:00",
      status: "Cancelled",
      qrToken: "QR-BNS-0006-VOLLEY",
      activeSlotKey: null,
      activeUserSlotKey: null,
    },
  });

  // RES-007: AutoCancelled yesterday
  await prisma.reservation.create({
    data: {
      reservationId: "BNS-2026-0007",
      userId: "USR-STU-02",
      facilityId: "FAC-BADMINTON",
      bookingDate: yesterday,
      startTime: "18:00",
      endTime: "19:00",
      status: "AutoCancelled",
      qrToken: "QR-BNS-0007-BADMINTON",
      activeSlotKey: null,
      activeUserSlotKey: null,
    },
  });

  // Update activeBookingCount accurately
  await prisma.registeredUser.update({
    where: { userId: "USR-STU-01" },
    data: { activeBookingCount: 1 },
  });
  await prisma.registeredUser.update({
    where: { userId: "USR-STU-02" },
    data: { activeBookingCount: 1 },
  });
  await prisma.registeredUser.update({
    where: { userId: "USR-LEC-01" },
    data: { activeBookingCount: 1 },
  });
  await prisma.registeredUser.update({
    where: { userId: "USR-STF-01" },
    data: { activeBookingCount: 1 },
  });

  // 5. Seed Open Match Lobbies (Open + Full, maxPlayers = tambahan pemain yang dicari)
  await prisma.openMatch.create({
    data: {
      matchId: "OM-2026-0001",
      reservationId: "BNS-2026-0002",
      title: "Sparring Futsal Sore BINUS @Malang",
      maxPlayers: 4,
      currentPlayers: 1,
      status: "Open",
      participants: {
        create: [{ userId: "USR-STU-03" }],
      },
    },
  });

  await prisma.openMatch.create({
    data: {
      matchId: "OM-2026-0002",
      reservationId: "BNS-2026-0003",
      title: "Main Ganda Badminton Dosen & Mahasiswa",
      maxPlayers: 2,
      currentPlayers: 2,
      status: "Full",
      participants: {
        create: [{ userId: "USR-STU-01" }, { userId: "USR-STU-02" }],
      },
    },
  });

  // 6. Seed Schedule Block (Acara UKM besok pagi 08:00-09:00)
  await prisma.scheduleBlock.create({
    data: {
      blockId: "BLK-2026-0001",
      facilityId: "FAC-BASKET",
      blockDate: tomorrow,
      startTime: "08:00",
      endTime: "09:00",
      reason: "Latihan Resmi UKM Basket BINUS @Malang",
      createdByAdminId: "USR-ADM-01",
    },
  });

  // 7. Seed Damage Reports (Open, InProgress, Fixed - severity Low, Med, High)
  await prisma.damageReport.createMany({
    data: [
      {
        reportId: "DMG-2026-0001",
        facilityId: "FAC-BADMINTON",
        userId: "USR-STU-01",
        description: "Tiang dan pengait net sisi kanan agak longgar saat dikencangkan.",
        photoUrl: samplePhotoUrl,
        severity: "Med",
        status: "Open",
      },
      {
        reportId: "DMG-2026-0002",
        facilityId: "FAC-BASKET",
        userId: "USR-STF-01",
        adminId: "USR-ADM-01",
        description: "Lampu sorot sudut utara berkedip di jam petang.",
        photoUrl: samplePhotoUrl,
        severity: "High",
        status: "InProgress",
      },
      {
        reportId: "DMG-2026-0003",
        facilityId: "FAC-FUTSAL",
        userId: "USR-STU-02",
        adminId: "USR-ADM-01",
        description: "Jaring gawang sisi timur sobek ringan di bagian bawah.",
        photoUrl: samplePhotoUrl,
        severity: "Low",
        status: "Fixed",
      },
    ],
  });

  // 8. Seed Facility Feedback (UC-13)
  await prisma.facilityFeedback.createMany({
    data: [
      {
        feedbackId: "FB-2026-0001",
        userId: "USR-STF-01",
        adminId: "USR-ADM-01",
        category: "Cleanliness",
        rating: 5,
        comment: "Kebersihan area lapangan badminton dan ruang ganti sudah sangat baik.",
        adminResponse: "Terima kasih atas masukannya. Tim kebersihan akan menjaga jadwal pembersihan rutin.",
      },
      {
        feedbackId: "FB-2026-0002",
        userId: "USR-STU-01",
        category: "Service",
        rating: 4,
        comment: "Mohon penambahan rak penyimpanan tas di dekat pintu masuk Sports Hall.",
      },
    ],
  });

  // 9. Seed Notifications & Audit Logs
  await prisma.notification.createMany({
    data: [
      {
        userId: "USR-STU-01",
        channel: "Email",
        title: "Konfirmasi Reservasi BNS-2026-0001",
        message: `Reservasi Badminton Court pada ${today} pukul ${res1Start}-${res1End} WIB berstatus Confirmed. Gunakan Binusian Card atau QR Code saat Check-In di kiosk.`,
      },
      {
        userId: "USR-STU-01",
        channel: "WhatsApp",
        title: "Pengingat Jadwal Main",
        message: `Pengingat: Anda memiliki jadwal di Badminton Court hari ini pukul ${res1Start}-${res1End} WIB. Harap check-in maksimal 15 menit setelah jam mulai.`,
      },
      {
        userId: "USR-ADM-01",
        channel: "System",
        title: "Tiket Kerusakan Baru DMG-2026-0001",
        message: "Laporan kerusakan tingkat Medium masuk pada Badminton Court dan menunggu tindak lanjut.",
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        userId: "USR-STU-01",
        action: "RESERVATION_CREATED",
        entityType: "Reservation",
        entityId: "BNS-2026-0001",
        details: `Booking Badminton Court (${today} ${res1Start}-${res1End})`,
      },
      {
        userId: "USR-STF-01",
        action: "CHECK_IN",
        entityType: "Reservation",
        entityId: "BNS-2026-0004",
        details: "Check-In via BinusianCard pada KIOSK-GOR-01",
      },
      {
        userId: "USR-STF-01",
        action: "EQUIPMENT_BORROWED",
        entityType: "EquipmentLoan",
        entityId: "LN-2026-0001",
        details: "Pinjam 1x Bola Basket pada KIOSK-GOR-01",
      },
      {
        userId: "USR-STU-01",
        action: "DAMAGE_REPORTED",
        entityType: "DamageReport",
        entityId: "DMG-2026-0001",
        details: "Lapor kerusakan Badminton Court (severity: Med)",
      },
    ],
  });

  console.log("Seed BINUS Sports Facility Booking System selesai.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
