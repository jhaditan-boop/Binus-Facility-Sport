import { NextResponse } from "next/server";
import { z } from "zod";
import { ssoAuthAdapter } from "@/lib/adapters/sso";
import { createSessionCookie } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

const ssoSchema = z
  .object({
    userId: z.string().trim().min(1).optional(),
    email: z.string().email().optional(),
    simulateTimeout: z.boolean().optional(),
  })
  .refine((d) => Boolean(d.userId || d.email || d.simulateTimeout), {
    message: "Akun BINUS SSO wajib dipilih.",
  });

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ssoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Permintaan login BINUS SSO tidak valid." },
        { status: 400 }
      );
    }

    const result = await ssoAuthAdapter.authenticateByTokenOrAccount(parsed.data);
    if (!result.ok || !result.user) {
      const status = result.code === "SSO_TIMEOUT" ? 504 : 403;
      return NextResponse.json({ error: result.message, code: result.code }, { status });
    }

    await createSessionCookie(result.user.userId);
    await recordAuditLog({
      userId: result.user.userId,
      action: "LOGIN_SSO",
      entityType: "User",
      entityId: result.user.userId,
      details: `Login berhasil via BINUS SSO (${result.user.role})`,
    });

    return NextResponse.json({ user: result.user });
  } catch (err) {
    console.error("[API /auth/sso]", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat memproses autentikasi BINUS SSO." },
      { status: 500 }
    );
  }
}
