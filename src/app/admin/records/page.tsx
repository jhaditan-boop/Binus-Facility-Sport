import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";
import { AdminRecordsClient } from "@/components/AdminRecordsClient";

export default async function AdminRecordsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "Admin") redirect("/schedule");

  const [facilities, openDamageCount] = await Promise.all([
    prisma.sportsFacility.findMany({ orderBy: { facilityName: "asc" } }),
    prisma.damageReport.count({ where: { status: "Open" } }),
  ]);

  return (
    <AppShell user={user} openDamageAlertCount={openDamageCount}>
      <AdminRecordsClient facilities={facilities} />
    </AppShell>
  );
}
