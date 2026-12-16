import { NextResponse } from "next/server";
import { prisma, ensureSqliteWal } from "@/lib/prisma";

export async function GET() {
  await ensureSqliteWal();
  const items = await prisma.equipmentItem.findMany({
    orderBy: { itemName: "asc" },
  });
  return NextResponse.json({ items });
}
