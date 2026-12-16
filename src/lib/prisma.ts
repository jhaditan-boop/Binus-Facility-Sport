import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  walInitialized?: boolean;
  writeQueue?: Promise<void>;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * Mengaktifkan SQLite WAL mode & busy_timeout agar transaksi paralel (NFR-2.2)
 * tidak mengalami SQLITE_BUSY saat 100 pengguna memesan bersamaan.
 */
export async function ensureSqliteWal(): Promise<void> {
  if (globalForPrisma.walInitialized) return;
  try {
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 10000;");
    globalForPrisma.walInitialized = true;
  } catch {
    // Abaikan jika dipanggil saat build tanpa db aktif
  }
}

/**
 * Menserialisasikan transaksi tulis dalam proses Node + retry jika terjadi lock eksternal
 * agar 100 permintaan bersamaan (NFR-2.2) bebas SQLITE_BUSY/P2028 sambil tetap dilindungi
 * unique constraint activeSlotKey & activeUserSlotKey di level SQLite.
 */
export async function withSqliteRetry<T>(fn: () => Promise<T>, maxRetries = 8): Promise<T> {
  await ensureSqliteWal();
  const prev = globalForPrisma.writeQueue ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForPrisma.writeQueue = next;

  await prev;
  try {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: unknown) {
        lastError = err;
        const code = (err as { code?: string })?.code;
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        const isBusy =
          code === "P2028" ||
          code === "P2034" ||
          code === "P1008" ||
          msg.includes("sqlite_busy") ||
          msg.includes("database is locked") ||
          msg.includes("write conflict") ||
          msg.includes("unable to start a transaction");
        if (!isBusy || attempt === maxRetries) {
          throw err;
        }
        const delayMs = 20 + Math.floor(Math.random() * 40) * (attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 200)));
      }
    }
    throw lastError;
  } finally {
    release();
  }
}
