import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { formatWibDate } from "@/lib/time";
import { AppShell } from "@/components/AppShell";
import { AdminReportsClient } from "@/components/AdminReportsClient";

export default async function AdminReportsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "Admin") redirect("/schedule");

  const [facilities, openDamageCount] = await Promise.all([
    prisma.sportsFacility.findMany({ orderBy: { facilityName: "asc" } }),
    prisma.damageReport.count({ where: { status: "Open" } }),
  ]);

  const todayWib = formatWibDate();

  return (
    <AppShell user={user} openDamageAlertCount={openDamageCount}>
      <AdminReportsClient facilities={facilities} todayWib={todayWib} />
    </AppShell>
  );
}
