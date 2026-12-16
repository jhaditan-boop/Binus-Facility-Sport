import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";
import { DamageReportClient } from "@/components/DamageReportClient";

export default async function DamageReportPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "Admin") redirect("/admin/records?tab=damages");

  const facilities = await prisma.sportsFacility.findMany({
    orderBy: { facilityName: "asc" },
  });

  return (
    <AppShell user={user}>
      <DamageReportClient facilities={facilities} />
    </AppShell>
  );
}
