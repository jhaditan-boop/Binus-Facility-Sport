import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/session";
import { runReservationSchedulerOnce } from "@/lib/scheduler";

export async function POST() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const summary = await runReservationSchedulerOnce();
  return NextResponse.json({ summary });
}
