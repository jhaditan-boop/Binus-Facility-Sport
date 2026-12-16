import { NextResponse } from "next/server";
import { prisma, ensureSqliteWal } from "@/lib/prisma";

// Daftar akun contoh untuk halaman simulasi BINUS SSO (UC-1 S-1)
export async function GET() {
  await ensureSqliteWal();
  const users = await prisma.user.findMany({
    include: {
      registeredUser: true,
      administrator: true,
    },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
  });

  return NextResponse.json({
    accounts: users.map((u) => ({
      userId: u.userId,
      fullName: u.fullName,
      email: u.email,
      binusianCardId: u.binusianCardId,
      role: u.role,
      isActive: u.isActive,
      nimOrNik: u.registeredUser?.nimOrNik ?? null,
      facultyOrUnit:
        u.registeredUser?.facultyOrUnit ?? u.administrator?.assignedUnit ?? null,
    })),
  });
}
