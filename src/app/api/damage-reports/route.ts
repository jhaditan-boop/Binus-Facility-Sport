import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRegisteredUser } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";
import { notificationSender } from "@/lib/adapters/notification";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB (UC-12 NF 2)
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const reports = await prisma.damageReport.findMany({
    where: auth.user.role === "Admin" ? undefined : { userId: auth.user.userId },
    include: {
      facility: true,
      reporter: { select: { userId: true, fullName: true, role: true } },
      reviewer: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: { reportedAt: "desc" },
  });

  return NextResponse.json({ reports });
}

export async function POST(req: Request) {
  const auth = await requireRegisteredUser();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const formData = await req.formData();
    const facilityId = String(formData.get("facilityId") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const rawSeverity = String(formData.get("severity") || "").trim();
    const photo = formData.get("photo");

    // Normalisasi jika klien mengirim "Medium" ke enum DB "Med" (Keputusan #4)
    const severity = rawSeverity === "Medium" ? "Med" : rawSeverity;

    if (!facilityId) {
      return NextResponse.json({ error: "Lapangan terdampak wajib dipilih." }, { status: 400 });
    }
    if (description.length < 5) {
      return NextResponse.json(
        { error: "Deskripsi kerusakan wajib diisi minimal 5 karakter." },
        { status: 400 }
      );
    }
    if (!["Low", "Med", "High"].includes(severity)) {
      return NextResponse.json(
        { error: "Tingkat keparahan harus Low, Medium (Med), atau High." },
        { status: 400 }
      );
    }
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json(
        { error: "Foto bukti kerusakan (JPG/PNG/WebP, maks 5 MB) wajib diunggah." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_MIME_TO_EXT[photo.type.toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        { error: "Format berkas tidak didukung. Gunakan JPG, PNG, atau WebP." },
        { status: 400 }
      );
    }
    if (photo.size > MAX_PHOTO_BYTES) {
      return NextResponse.json(
        { error: "Ukuran foto melebihi batas maksimal 5 MB." },
        { status: 400 }
      );
    }

    const facility = await prisma.sportsFacility.findUnique({ where: { facilityId } });
    if (!facility) {
      return NextResponse.json({ error: "Lapangan tidak ditemukan." }, { status: 404 });
    }

    const reportId = `DMG-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const safeFilename = `${reportId}${ext}`;
    const uploadDir = path.join(process.cwd(), "uploads", "damage");
    fs.mkdirSync(uploadDir, { recursive: true });
    const bytes = Buffer.from(await photo.arrayBuffer());
    fs.writeFileSync(path.join(uploadDir, safeFilename), bytes);

    const photoUrl = `/api/uploads/damage/${safeFilename}`;

    const report = await prisma.damageReport.create({
      data: {
        reportId,
        facilityId,
        userId: auth.user.userId,
        description,
        photoUrl,
        severity,
        status: "Open",
      },
      include: { facility: true },
    });

    // Kirim peringatan ke semua Administrator aktif (UC-12 NF 3)
    const admins = await prisma.user.findMany({
      where: { role: "Admin", isActive: true },
      select: { userId: true },
    });
    await notificationSender.sendBulk(
      admins.map((a) => ({
        userId: a.userId,
        channel: "System" as const,
        title: `Tiket Kerusakan Baru ${report.reportId} (${severity === "Med" ? "Medium" : severity})`,
        message: `${auth.user.fullName} melaporkan kerusakan pada ${facility.facilityName}: "${description}".`,
      }))
    );

    await recordAuditLog({
      userId: auth.user.userId,
      action: "DAMAGE_REPORTED",
      entityType: "DamageReport",
      entityId: report.reportId,
      details: `Lapor kerusakan ${facility.facilityName} (severity: ${severity})`,
    });

    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    console.error("[API POST /damage-reports]", err);
    return NextResponse.json({ error: "Gagal mengirim laporan kerusakan." }, { status: 500 });
  }
}
