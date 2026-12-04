import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/supabase/env";

let visitorClient: SupabaseClient | null = null;

export function getVisitorClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  const env = getSupabaseEnv();

  if (!env) {
    return null;
  }

  if (!visitorClient) {
    visitorClient = createClient(env.url, env.anonKey, {
      auth: {
        storageKey: "kefu-visitor",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
  }

  return visitorClient;
}
