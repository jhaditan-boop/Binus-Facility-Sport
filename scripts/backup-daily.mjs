/**
 * Skrip Backup Harian Otomatis Pukul 23.00 WIB (NFR-1.3)
 * Mencadangkan database SQLite (prisma/dev.db) dan media foto kerusakan (uploads/damage/)
 * ke folder backups/YYYY-MM-DD/ dengan masa simpan minimal 30 hari.
 *
 * Cara jalan manual: npm run backup
 * Dijadwalkan di server produksi melalui Windows Task Scheduler / cron pukul 23:00 WIB.
 */

import fs from "node:fs";
import path from "node:path";

const RETENTION_DAYS = 30;
const ROOT = process.cwd();
const DB_SOURCE = path.join(ROOT, "prisma", "dev.db");
const UPLOADS_SOURCE = path.join(ROOT, "uploads", "damage");
const BACKUP_ROOT = path.join(ROOT, "backups");

function getWibDateStr(date = new Date()) {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
      count += 1;
    }
  }
  return count;
}

function pruneOldBackups(cutoffDays) {
  if (!fs.existsSync(BACKUP_ROOT)) return 0;
  const now = Date.now();
  let removed = 0;
  for (const entry of fs.readdirSync(BACKUP_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) continue;
    const folderTime = Date.parse(`${entry.name}T00:00:00Z`);
    if (Number.isNaN(folderTime)) continue;
    const ageDays = (now - folderTime) / 86400000;
    if (ageDays > cutoffDays) {
      fs.rmSync(path.join(BACKUP_ROOT, entry.name), { recursive: true, force: true });
      removed += 1;
    }
  }
  return removed;
}

function main() {
  const dateFolder = getWibDateStr();
  const targetDir = path.join(BACKUP_ROOT, dateFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  if (fs.existsSync(DB_SOURCE)) {
    fs.copyFileSync(DB_SOURCE, path.join(targetDir, "dev.db"));
  } else {
    console.warn(`[Backup] Database sumber belum ditemukan di ${DB_SOURCE}`);
  }

  for (const suffix of ["-wal", "-shm"]) {
    const sideFile = `${DB_SOURCE}${suffix}`;
    if (fs.existsSync(sideFile)) {
      fs.copyFileSync(sideFile, path.join(targetDir, `dev.db${suffix}`));
    }
  }

  const photoCount = copyDirRecursive(UPLOADS_SOURCE, path.join(targetDir, "uploads-damage"));
  const removedOld = pruneOldBackups(RETENTION_DAYS);

  console.log(
    `[Backup NFR-1.3] Selesai ke ${targetDir} (foto kerusakan: ${photoCount} berkas, folder >30 hari dihapus: ${removedOld}).`
  );
}

main();
