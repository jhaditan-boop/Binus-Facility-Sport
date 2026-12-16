import { prisma } from "@/lib/prisma";

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}

/**
 * Mencatat AuditLog (NFR-3.3) untuk setiap aktivitas penting:
 * booking, pembatalan, check-in, auto-cancel, peminjaman alat, laporan kerusakan, & aksi admin.
 */
export async function recordAuditLog(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      details: input.details,
    },
  });
}
