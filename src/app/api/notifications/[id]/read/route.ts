import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/session";

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;

  if (id === "all") {
    await prisma.notification.updateMany({
      where: { userId: auth.user.userId, isRead: false },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  const notif = await prisma.notification.findUnique({
    where: { notificationId: id },
  });
  if (!notif || notif.userId !== auth.user.userId) {
    return NextResponse.json({ error: "Notifikasi tidak ditemukan." }, { status: 404 });
  }

  await prisma.notification.update({
    where: { notificationId: id },
    data: { isRead: true },
  });

  return NextResponse.json({ ok: true });
}
