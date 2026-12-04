import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

let agentClient: SupabaseClient | null = null;

export function getAgentClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  const env = getSupabaseEnv();

  if (!env) {
    return null;
  }

  if (!agentClient) {
    agentClient = createBrowserClient(env.url, env.anonKey);
  }

  return agentClient;
}
