import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

let superviseClient: SupabaseClient | null = null;

export function getSuperviseClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  const env = getSupabaseEnv();

  if (!env) {
    return null;
  }

  if (!superviseClient) {
    superviseClient = createClient(env.url, env.anonKey, {
      auth: {
        storageKey: "kefu-supervise",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  return superviseClient;
}