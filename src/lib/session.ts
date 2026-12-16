import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma, ensureSqliteWal } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "binus_sports_session";

export interface SessionUser {
  userId: string;
  fullName: string;
  email: string;
  binusianCardId: string;
  role: "Student" | "Lecturer" | "Staff" | "Admin";
  isActive: boolean;
  nimOrNik?: string;
  facultyOrUnit?: string;
  adminLevel?: string;
  assignedUnit?: string;
}

function getSecret(): string {
  return process.env.SESSION_SECRET || "binus-sports-hall-malang-dev-secret-2026";
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");
}

export function encodeSessionToken(userId: string): string {
  const payload = JSON.stringify({
    uid: userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function decodeSessionToken(token: string | undefined): { uid: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expected = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

export async function createSessionCookie(userId: string): Promise<void> {
  const token = encodeSessionToken(userId);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  await ensureSqliteWal();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const decoded = decodeSessionToken(token);
  if (!decoded) return null;

  const user = await prisma.user.findUnique({
    where: { userId: decoded.uid },
    include: {
      registeredUser: true,
      administrator: true,
    },
  });

  if (!user || !user.isActive) return null;

  return {
    userId: user.userId,
    fullName: user.fullName,
    email: user.email,
    binusianCardId: user.binusianCardId,
    role: user.role as SessionUser["role"],
    isActive: user.isActive,
    nimOrNik: user.registeredUser?.nimOrNik,
    facultyOrUnit: user.registeredUser?.facultyOrUnit,
    adminLevel: user.administrator?.adminLevel,
    assignedUnit: user.administrator?.assignedUnit,
  };
}

export async function requireAuth(): Promise<
  { user: SessionUser; errorResponse?: never } | { user?: never; errorResponse: Response }
> {
  const user = await getSessionUser();
  if (!user) {
    return {
      errorResponse: Response.json(
        { error: "Silakan login terlebih dahulu menggunakan BINUS SSO." },
        { status: 401 }
      ),
    };
  }
  return { user };
}

export async function requireRegisteredUser(): Promise<
  { user: SessionUser; errorResponse?: never } | { user?: never; errorResponse: Response }
> {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth;
  if (auth.user.role === "Admin") {
    return {
      errorResponse: Response.json(
        { error: "Aksi ini khusus untuk akun civitas terdaftar (Student/Lecturer/Staff)." },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export async function requireAdmin(): Promise<
  { user: SessionUser; errorResponse?: never } | { user?: never; errorResponse: Response }
> {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth;
  if (auth.user.role !== "Admin") {
    return {
      errorResponse: Response.json(
        { error: "Akses ditolak. Menu dan aksi ini khusus untuk Administrator GOR." },
        { status: 403 }
      ),
    };
  }
  return auth;
}
