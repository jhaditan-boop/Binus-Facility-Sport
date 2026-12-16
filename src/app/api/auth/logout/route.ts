import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionUser } from "@/lib/session";
import { recordAuditLog } from "@/lib/audit";

export async function POST() {
  const user = await getSessionUser();
  if (user) {
    await recordAuditLog({
      userId: user.userId,
      action: "LOGOUT",
      entityType: "User",
      entityId: user.userId,
      details: "Pengguna keluar dari sesi",
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
