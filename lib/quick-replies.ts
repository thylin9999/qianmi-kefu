import type { SupabaseClient } from "@supabase/supabase-js";

export const QUICK_REPLY_MAX = 30;
export const QUICK_REPLY_LENGTH = 200;

export type QuickReply = {
  id: string;
  body: string;
  sort_order: number;
};

export function validateQuickReply(body: string, count: number, mode: "add" | "edit") {
  const trimmed = body.trim();

  if (!trimmed || trimmed.length > QUICK_REPLY_LENGTH) {
    return "QUICK_REPLY_LENGTH" as const;
  }

  if (mode === "add" && count >= QUICK_REPLY_MAX) {
    return "QUICK_REPLY_LIMIT" as const;
  }

  return null;
}

export async function listQuickReplies(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("agent_quick_replies")
    .select("id, body, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as QuickReply[];
}

async function currentUserId(supabase: SupabaseClient) {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;

  if (!userId) {
    throw new Error("SESSION");
  }

  return userId;
}

export async function createQuickReply(supabase: SupabaseClient, body: string, sortOrder: number) {
  const agentId = await currentUserId(supabase);
  const { data, error } = await supabase
    .from("agent_quick_replies")
    .insert({ agent_id: agentId, body: body.trim(), sort_order: sortOrder })
    .select("id, body, sort_order")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data as QuickReply;
}

export async function updateQuickReply(supabase: SupabaseClient, id: string, body: string) {
  const { data, error } = await supabase
    .from("agent_quick_replies")
    .update({ body: body.trim() })
    .eq("id", id)
    .select("id, body, sort_order")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data as QuickReply;
}

export async function deleteQuickReply(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from("agent_quick_replies").delete().eq("id", id);

  if (error) {
    throw new Error(error.message);
  }
}
