import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { FeedbackClient } from "@/components/FeedbackClient";

export default async function FeedbackPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "Admin") redirect("/admin/feedback");

  return (
    <AppShell user={user}>
      <FeedbackClient />
    </AppShell>
  );
}
