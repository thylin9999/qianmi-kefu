import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AgentDesk } from "@/components/agent-desk";
import { AgentUnavailable, CheckingSession } from "@/components/agent-status-text";
import { emailToAccount } from "@/lib/auth-account";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { absolute: "千米" },
  description: "千米客服接待多个客户。",
};

export default function AgentHomePage() {
  return (
    <Suspense fallback={<CheckingSession />}>
      <AgentSession />
    </Suspense>
  );
}

async function AgentSession() {
  await connection();

  if (!getSupabaseEnv()) {
    return <AgentUnavailable />;
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;

  if (!email) {
    redirect("/agent/login");
  }

  return <AgentDesk account={emailToAccount(email)} />;
}
