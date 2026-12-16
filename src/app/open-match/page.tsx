import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { OpenMatchClient } from "@/components/OpenMatchClient";

export default async function OpenMatchPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "Admin") redirect("/admin/records");

  return (
    <AppShell user={user}>
      <OpenMatchClient currentUserId={user.userId} />
    </AppShell>
  );
}
