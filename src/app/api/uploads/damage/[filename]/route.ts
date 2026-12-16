import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

const MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const cleanName = path.basename(filename);
  const ext = path.extname(cleanName).toLowerCase();
  const contentType = MIME_MAP[ext];
  if (!contentType) {
    return NextResponse.json({ error: "Format berkas tidak diizinkan." }, { status: 400 });
  }

  const filePath = path.join(process.cwd(), "uploads", "damage", cleanName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Foto tidak ditemukan." }, { status: 404 });
  }

  const buf = fs.readFileSync(filePath);
  return new Response(buf, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
