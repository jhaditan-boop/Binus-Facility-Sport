import { prisma } from "@/lib/prisma";

export interface CardReadResult {
  ok: boolean;
  message?: string;
  user?: {
    userId: string;
    fullName: string;
    email: string;
    role: string;
    binusianCardId: string;
    isActive: boolean;
    nimOrNik?: string;
  };
}

/**
 * Interface adapter pembacaan Binusian Card RFID/NFC & QR Scanner di kiosk GOR.
 * Dapat ditukar dengan driver WebHID / serial / NFC reader nyata tanpa mengubah alur kiosk.
 */
export interface ICardReaderAdapter {
  readByCardId(binusianCardId: string): Promise<CardReadResult>;
}

export class SimulatedCardReaderAdapter implements ICardReaderAdapter {
  async readByCardId(binusianCardId: string): Promise<CardReadResult> {
    const cleanId = binusianCardId.trim();
    if (!cleanId) {
      return { ok: false, message: "ID Binusian Card tidak boleh kosong." };
    }

    const user = await prisma.user.findUnique({
      where: { binusianCardId: cleanId },
      include: { registeredUser: true },
    });

    if (!user || !user.isActive) {
      return {
        ok: false,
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
        isActive: user.isActive,
        nimOrNik: user.registeredUser?.nimOrNik,
      },
    };
  }
}

export const cardReaderAdapter: ICardReaderAdapter = new SimulatedCardReaderAdapter();
