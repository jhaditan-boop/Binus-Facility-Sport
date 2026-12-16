# BINUS Sports Facility Booking System (BINUS @Malang)

Aplikasi web reservasi dan layanan terpadu **Sports and Multipurpose Hall BINUS @Malang**, dibangun mengikuti dokumen `System_Proposal_BINUS_Sports_Facility_Booking_System_Final-v3.docx` beserta seluruh diagram UML 2.5 (13 Use Cases, 9 Business Rules, 10 modul Functional Requirements, 11 Nonfunctional Requirements, dan 12 kelas domain).

## Teknologi yang Digunakan

- **Framework:** Next.js 15 (App Router) + TypeScript
- **Antarmuka:** Tailwind CSS (responsif mobile dan desktop, NFR-1.1)
- **Database & ORM:** Prisma 6 + SQLite (mode `WAL` + unique constraint anti double booking)
- **Utilitas:** `qrcode` (Digital QR Code), `jspdf` + `jspdf-autotable` (Ekspor PDF), `exceljs` (Ekspor Excel `.xlsx`), `zod` (Validasi input)

---

## Panduan Instalasi & Menjalankan dari Nol (Untuk Pemula)

### Prasyarat
- **Node.js** versi 20 atau lebih baru (disarankan Node.js LTS) dan **npm**.
- Terminal (PowerShell, Command Prompt, atau Terminal VS Code) di dalam folder proyek `D:\WebSite_PDM`.

### Langkah 1: Pasang Dependensi
```bash
npm install
```

### Langkah 2: Buat Database SQLite & Isi Data Contoh (Seed)
```bash
npx prisma generate
npm run db:push
npm run db:seed
```
Jika suatu saat ingin mengulang database dari awal dengan data contoh bersih:
```bash
npm run db:reset
```

### Langkah 3: Jalankan Aplikasi (Mode Pengembangan)
```bash
npm run dev
```
Buka browser lalu akses `http://localhost:3000` (otomatis diarahkan ke `/login`).

### Menjalankan dalam Mode Produksi
```bash
npm run build
npm run start
```

### Menjalankan Uji Skenario Otomatis & Backup Harian
- **Uji Skenario End-to-End** (menguji double booking bersamaan, jadwal ganda, pembatalan setelah jam mulai, auto-cancel no-show, stok alat habis, Open Match penuh, upload foto > 5 MB, dll.):
  ```bash
  node scripts/verify-scenarios.mjs
  ```
- **Skrip Backup Harian NFR-1.3** (menyimpan cadangan database & foto kerusakan ke `backups/YYYY-MM-DD/` dengan retensi 30 hari):
  ```bash
  npm run backup
  ```

---

## Akun Contoh per Peran (Seed Data)

Semua akun di bawah tersedia pada halaman simulasi login (`/login`) dan dapat dicoba melalui **BINUS SSO (S-1)** maupun **Tap Binusian Card (S-2)** serta layar kiosk (`/kiosk`).

| Peran | Nama Lengkap | User ID | Email | NIM / NIK | Binusian Card ID | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Student** | Alvis Obeddito | `USR-STU-01` | `alvis.obeddito@binus.ac.id` | `2702210001` | `BNS-CARD-1001` | Aktif |
| **Student** | Joe Haditan | `USR-STU-02` | `joe.haditan@binus.ac.id` | `2702210002` | `BNS-CARD-1002` | Aktif |
| **Student** | Keefe Jasver Ortwin | `USR-STU-03` | `keefe.ortwin@binus.ac.id` | `2702210003` | `BNS-CARD-1003` | Aktif |
| **Lecturer** | Dr. Rina Kusuma, S.Kom., M.T. | `USR-LEC-01` | `rina.kusuma@binus.ac.id` | `D6101` | `BNS-CARD-2001` | Aktif |
| **Staff** | Budi Santoso | `USR-STF-01` | `budi.santoso@binus.ac.id` | `S3201` | `BNS-CARD-3001` | Aktif |
| **Administrator** | Hendra Wijaya (Admin GOR) | `USR-ADM-01` | `admin.gor@binus.ac.id` | `-` | `BNS-CARD-9001` | Aktif |
| **Student (Non-Aktif)** | Alumni Nonaktif (Simulasi Tolak) | `USR-INACTIVE-01` | `nonaktif.alumni@binus.ac.id` | `2501999999` | `BNS-CARD-9999` | Tidak Aktif (ditolak BR #4) |

---

## Daftar Bagian Simulasi & Lokasi Adapter Produksi

Integrasi eksternal yang belum terhubung langsung ke infrastruktur kampus dipisahkan di balik interface/adapter agar mudah diganti tanpa mengubah alur aplikasi:

1. **BINUS SSO (OAuth 2.0 / OpenID Connect Microsoft Entra ID):**
   - Lokasi: `src/lib/adapters/sso.ts` (`ISsoAuthAdapter`, `SimulatedBinusSsoAdapter`).
   - Halaman: `/login` tab `Login with BINUS SSO (S-1)` (mendukung simulasi penolakan civitas non-aktif dan simulasi timeout koneksi).
   - Penggantian produksi: hubungkan ke Azure AD / Microsoft Entra ID OIDC callback sambil mempertahankan format return `SsoAuthResult`.
2. **Binusian Card Reader Kiosk (RFID/NFC Hardware):**
   - Lokasi: `src/lib/adapters/card-reader.ts` (`ICardReaderAdapter`, `SimulatedCardReaderAdapter`).
   - Halaman: `/kiosk` dan `/login` tab `Tap Binusian Card (S-2)` (menerima ketik/tempel `binusianCardId` dan token `QR`).
   - Penggantian produksi: hubungkan ke pembaca HID/Serial/WebUSB RFID Reader fisik di tablet kiosk Sports Hall.
3. **Notifikasi Email & WhatsApp:**
   - Lokasi: `src/lib/adapters/notification.ts` (`INotificationSender`, `DatabaseNotificationSender`, fungsi `sendNotification()`).
   - Perilaku saat ini: menyimpan seluruh notifikasi (`Email`, `WhatsApp`, `System`) ke tabel `Notification` dan menampilkannya pada drawer notifikasi di header aplikasi.
   - Penggantian produksi: tambahkan pengiriman ke SMTP BINUS dan WhatsApp Business API di dalam `send()` / `sendBulk()`.
4. **Backup Harian Pukul 23.00 WIB (NFR-1.3):**
   - Lokasi: `scripts/backup-daily.mjs` (`npm run backup`).
   - Perilaku saat ini: skrip manual/siap-jadwal yang menyalin `prisma/dev.db` dan `uploads/damage/` ke `backups/YYYY-MM-DD/` serta menghapus arsip lebih dari 30 hari.
   - Penggantian produksi: jadwalkan `node scripts/backup-daily.mjs` pada Windows Task Scheduler atau `cron` (`0 23 * * *`) di server.

---

## Struktur Basis Data (`prisma/schema.prisma`)

### 12 Kelas Domain Utama (Figure 8-1)
`User`, `RegisteredUser`, `Administrator`, `SportsFacility`, `OperatingSchedule`, `Reservation`, `CheckInRecord`, `OpenMatch`, `EquipmentLoan`, `DamageReport`, `FacilityFeedback`, `ReservationReport`.

### 5 Tabel Pendukung Teknis (Keputusan #5)
Tabel di bawah ditambahkan semata-mata untuk menopang kebutuhan UC/NFR pada dokumen tanpa menambah fitur di luar proposal:
1. `EquipmentItem`: master stok alat olahraga untuk UC-7 S-3 dan UC-10 (cek stok > 0, pengurangan & pemulihan stok).
2. `ScheduleBlock`: pemblokiran slot acara resmi kampus / UKM per tanggal dan jam untuk UC-2 AF 3a dan UC-7 S-2.
3. `OpenMatchParticipant`: daftar civitas yang bergabung ke lobi Open Match untuk UC-11.
4. `AuditLog`: pencatatan aktivitas penting beserta `userId` dan `timestamp` untuk NFR-3.3 dan UC-8.
5. `Notification`: penyimpanan pesan konfirmasi, pengingat, dan peringatan sistem simulasi Email/WhatsApp untuk FR 3.4, UC-3, UC-4, UC-7, UC-8, UC-11, UC-12, UC-13.

---

## Daftar Temuan Dokumen & Keputusan Implementasi

1. **Status `Reservation` (Figure 8-1 vs Figure 9-4 & UC):** Memakai versi State Machine & Use Case (`PendingValidation`, `Confirmed`, `CheckedIn`, `Completed`, `Cancelled`, `AutoCancelled`), bukan `Done`.
2. **Volleyball Court (0% pemilih survei):** Tetap disediakan penuh bersama Basketball, Futsal, dan Badminton Court (06.00-19.00 WIB, 13 slot/hari).
3. **Toleransi Check-In Auto-Cancel:** Default ditetapkan **15 menit** (`checkInToleranceMin = 15`), dapat diubah Administrator dalam rentang **15-20 menit** pada menu Manajemen Jadwal.
4. **Enum `DamageReport`:** Status memakai `Open`, `InProgress`, `Fixed` (bukan `Resolved`). Severity di database memakai `Low`, `Med`, `High` sesuai Figure 8-1, dan ditampilkan sebagai `"Medium"` di UI.
5. **Tabel & Kolom Pendukung Teknis:** `EquipmentItem`, `ScheduleBlock`, `OpenMatchParticipant`, `userId` pelapor/pengirim, `cancelReason`, `AuditLog`, dan `Notification` disetujui sebagai tabel pendukung teknis tanpa fitur tambahan.
6. **Kuota `OpenMatch`:** `maxPlayers` adalah jumlah pemain tambahan yang dicari (sesuai FR 6.1). Host tidak dihitung, `currentPlayers` mulai dari `0`, dan status otomatis menjadi `Full` saat `currentPlayers == maxPlayers`.
7. **Detail Operasional Tambahan:**
   - Quick Walk-In Booking di kiosk (UC-4 AF 3a) langsung berstatus `CheckedIn` dengan `CheckInRecord` dan tetap melewati validasi BR #3 serta BR #5.
   - Halaman jadwal (`/schedule`) hanya dapat dibuka setelah login (UC-2 dan Figure 7-2).
   - `Reservation` otomatis menjadi `Completed` setelah `endTime` lewat walaupun `EquipmentLoan` masih `Borrowed` (pinjaman tetap `Borrowed` sampai dikembalikan via tap ulang atau konfirmasi admin).
   - Folder proyek dibangun di `D:\WebSite_PDM`.

---

## Perubahan dari Dokumen Proposal

- **perubahan dari dokumen proposal: BR #3 diperluas menjadi kunci per slot untuk seluruh hall**
  - **Alasan:** Sports and Multipurpose Hall BINUS @Malang beroperasi sebagai satu ruang multifungsi, sehingga pemesanan satu lapangan pada tanggal dan jam tertentu memakai area hall yang sama dan menutup tiga lapangan lain pada slot waktu tersebut.
  - **Penerapan pada Sistem:**
    1. **Validasi & Database:** Unique constraint `Reservation.activeSlotKey` dikunci pada `(bookingDate, startTime)` untuk seluruh hall (`PendingValidation`, `Confirmed`, `CheckedIn`), tidak lagi per `facilityId`. Pesan penolakan lintas lapangan: `"Slot ini sudah dipakai untuk lapangan lain karena hall bersifat multifungsi."`
    2. **Tampilan Jadwal (`/schedule`):** Slot pada tiga lapangan lain otomatis berstatus `Booked` dengan keterangan `"Dipakai untuk [nama lapangan]"`.
    3. **Kiosk Quick Walk-In (`/kiosk`):** Opsi Quick Walk-In hanya muncul bila belum ada reservasi aktif maupun blokir acara kampus di seluruh hall pada slot jam berjalan.
    4. **Pelepasan Slot:** Pembatalan mandiri (UC-5), pembatalan admin (UC-8), dan auto-cancel no-show (UC-4 S-1) mengosongkan `activeSlotKey` sehingga seluruh lapangan di slot tersebut kembali `Available`.
    5. **Maintenance vs Blokir Acara Kampus:** Status `Maintenance` pada satu lapangan hanya menutup lapangan yang bersangkutan, sedangkan blokir acara kampus/UKM (`ScheduleBlock`) menutup seluruh hall pada rentang waktu yang diblokir dan mendeteksi seluruh reservasi `Confirmed` terdampak.
