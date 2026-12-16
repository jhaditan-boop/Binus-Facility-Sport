import { prisma } from "@/lib/prisma";

export interface NotificationPayload {
  userId: string;
  channel: "Email" | "WhatsApp" | "System";
  title: string;
  message: string;
}

/**
 * Interface pengirim notifikasi Email / WhatsApp (FR 3.4).
 * Implementasi saat ini menyimpan ke database agar bisa dilihat di aplikasi.
 * Untuk produksi, cukup ganti body sendNotification dengan provider SMTP / WhatsApp Gateway.
 */
export interface INotificationSender {
  send(payload: NotificationPayload): Promise<void>;
  sendBulk(payloads: NotificationPayload[]): Promise<void>;
}

export class DatabaseNotificationSender implements INotificationSender {
  async send(payload: NotificationPayload): Promise<void> {
    await prisma.notification.create({
      data: {
        userId: payload.userId,
        channel: payload.channel,
        title: payload.title,
        message: payload.message,
      },
    });
  }

  async sendBulk(payloads: NotificationPayload[]): Promise<void> {
    if (payloads.length === 0) return;
    await prisma.notification.createMany({
      data: payloads.map((p) => ({
        userId: p.userId,
        channel: p.channel,
        title: p.title,
        message: p.message,
      })),
    });
  }
}

export const notificationSender: INotificationSender = new DatabaseNotificationSender();

export async function sendNotification(payload: NotificationPayload): Promise<void> {
  return notificationSender.send(payload);
}
