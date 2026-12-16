import { prisma } from "@/lib/prisma";

export interface SsoAuthResult {
  ok: boolean;
  code?: "INVALID_OR_INACTIVE" | "SSO_TIMEOUT";
  message?: string;
  user?: {
    userId: string;
    fullName: string;
    email: string;
    role: string;
    binusianCardId: string;
    nimOrNik?: string;
  };
}

/**
 * Interface adapter BINUS SSO (OAuth 2.0 / OpenID Connect Microsoft Entra ID).
 * Ganti implementasi kelas di bawah saat integrasi produksi tanpa mengubah fitur lain.
 */
export interface ISsoAuthAdapter {
  authenticateByTokenOrAccount(params: {
    userId?: string;
    email?: string;
    simulateTimeout?: boolean;
  }): Promise<SsoAuthResult>;
}

export class SimulatedBinusSsoAdapter implements ISsoAuthAdapter {
  async authenticateByTokenOrAccount(params: {
    userId?: string;
    email?: string;
    simulateTimeout?: boolean;
  }): Promise<SsoAuthResult> {
    if (params.simulateTimeout) {
      return {
        ok: false,
        code: "SSO_TIMEOUT",
        message: "Koneksi ke BINUS SSO terputus atau timeout. Silakan coba lagi.",
      };
    }

    const user = await prisma.user.findFirst({
      where: params.userId
        ? { userId: params.userId }
        : params.email
          ? { email: params.email }
          : undefined,
      include: { registeredUser: true },
    });

    if (!user || !user.isActive) {
      return {
        ok: false,
        code: "INVALID_OR_INACTIVE",
        message: "Hanya civitas aktif BINUS @Malang yang diizinkan",
      };
    }

    return {
      ok: true,
      user: {
        userId: user.userId,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        binusianCardId: user.binusianCardId,
        nimOrNik: user.registeredUser?.nimOrNik,
      },
    };
  }
}

export const ssoAuthAdapter: ISsoAuthAdapter = new SimulatedBinusSsoAdapter();
