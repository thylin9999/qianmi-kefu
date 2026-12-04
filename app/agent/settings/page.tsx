import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AgentSettingsScreen } from "@/components/agent-settings-form";
import { CheckingSession } from "@/components/agent-status-text";
import { emailToAccount } from "@/lib/auth-account";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "设置",
  description: "客服自己的音量和快捷回复。",
};

export default function AgentSettingsPage() {
  return (
    <Suspense fallback={<CheckingSession />}>
      <SettingsSession />
    </Suspense>
  );
}

async function SettingsSession() {
  await connection();

  if (!getSupabaseEnv()) {
    redirect("/agent");
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;

  if (!email) {
    redirect("/agent/login");
  }

  return <AgentSettingsScreen account={emailToAccount(email)} />;
}
