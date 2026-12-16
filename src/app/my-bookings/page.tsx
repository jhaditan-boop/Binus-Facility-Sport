import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { MyBookingsClient } from "@/components/MyBookingsClient";

export default async function MyBookingsPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "Admin") {
    redirect("/admin/records");
  }

  return (
    <AppShell user={user}>
      <MyBookingsClient />
    </AppShell>
  );
}
