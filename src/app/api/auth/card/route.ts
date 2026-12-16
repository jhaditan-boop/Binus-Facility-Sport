import { NextResponse } from "next/server";
import { z } from "zod";
import { cardReaderAdapter } from "@/lib/adapters/card-reader";
import { createSessionCookie } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const cardSchema = z.object({
  binusianCardId: z.string().min(1, "ID Binusian Card wajib diisi."),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = cardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ID Binusian Card tidak valid." },
        { status: 400 }
      );
    }

    const result = await cardReaderAdapter.readByCardId(parsed.data.binusianCardId);
    if (!result.ok || !result.user) {
      return NextResponse.json({ error: result.message }, { status: 403 });
    }

    await createSessionCookie(result.user.userId);
    await recordAuditLog({
      userId: result.user.userId,
      action: "LOGIN_CARD",
      entityType: "User",
      entityId: result.user.userId,
      details: `Verifikasi via Binusian Card (${result.user.binusianCardId})`,
    });

    return NextResponse.json({ user: result.user });
  } catch (err) {
    console.error("[API /auth/card]", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat membaca Binusian Card." },
      { status: 500 }
    );
  }
}
