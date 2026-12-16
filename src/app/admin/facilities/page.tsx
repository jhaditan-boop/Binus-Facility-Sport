import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";
import { AdminFacilitiesClient } from "@/components/AdminFacilitiesClient";

export default async function AdminFacilitiesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "Admin") redirect("/schedule");

  const openDamageCount = await prisma.damageReport.count({
    where: { status: "Open" },
  });

  return (
    <AppShell user={user} openDamageAlertCount={openDamageCount}>
      <AdminFacilitiesClient />
    </AppShell>
  );
}
