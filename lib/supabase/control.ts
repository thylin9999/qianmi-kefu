import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

let controlClient: SupabaseClient | null = null;

export function getControlClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  const env = getSupabaseEnv();

  if (!env) {
    return null;
  }

  if (!controlClient) {
    controlClient = createClient(env.url, env.anonKey, {
      auth: {
        storageKey: "kefu-control",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  return controlClient;
}