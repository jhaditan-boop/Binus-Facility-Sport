import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { formatWibDate } from "@/lib/time";
import { AppShell } from "@/components/AppShell";
import { ScheduleClient } from "@/components/ScheduleClient";

export default async function SchedulePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "Admin") {
    redirect("/admin/records");
  }

  const facilities = await prisma.sportsFacility.findMany({
    orderBy: { facilityName: "asc" },
  });

  const todayWib = formatWibDate();

  return (
    <AppShell user={user}>
      <ScheduleClient facilities={facilities} initialDate={todayWib} />
    </AppShell>
  );
}
