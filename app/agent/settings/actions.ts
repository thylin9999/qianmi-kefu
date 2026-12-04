"use server";

import type { MessageKey } from "@/lib/i18n/messages";
import { createClient } from "@/lib/supabase/server";

export type ChangePasswordState = { error: MessageKey } | { ok: true } | null;

export async function changeAgentPassword(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const current = String(formData.get("current") ?? "").trim();
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!current || !next || !confirm) {
    return { error: "agent.passwordMissing" };
  }

  if (next !== confirm) {
    return { error: "agent.passwordMismatch" };
  }

  if (next.length < 6 || next.length > 72) {
    return { error: "error.password" };
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;

  if (!email) {
    return { error: "error.session" };
  }

  const verify = await supabase.auth.signInWithPassword({ email, password: current });
  if (verify.error) {
    return { error: "agent.passwordWrong" };
  }

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) {
    return { error: "error.password" };
  }

  return { ok: true };
}