import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChatMessage, SenderRole } from "@/lib/types";

type TextOverride = { message_id: string; body: string };
type ImageOverride = {
  message_id: string;
  image_path: string;
  image_name: string | null;
  image_type: string;
  image_size: number;
};

export async function attachCustomerOverrides(supabase: SupabaseClient, rows: ChatMessage[]) {
  if (rows.length === 0) {
    return rows;
  }

  const ids = rows.map((row) => row.id);
  const [textResult, imageResult] = await Promise.all([
    supabase.from("message_customer_text").select("message_id, body").in("message_id", ids),
    supabase
      .from("message_customer_image")
      .select("message_id, image_path, image_name, image_type, image_size")
      .in("message_id", ids),
  ]);

  const textMap = new Map(
    ((textResult.data ?? []) as TextOverride[]).map((row) => [String(row.message_id), String(row.body)]),
  );
  const imageMap = new Map(((imageResult.data ?? []) as ImageOverride[]).map((row) => [String(row.message_id), row]));

  return rows.map((row) => {
    const customerBody = textMap.get(row.id);
    const customerImage = imageMap.get(row.id);
    return {
      ...row,
      ...(customerBody ? { customer_body: customerBody } : {}),
      ...(customerImage
        ? {
            customer_image_path: customerImage.image_path,
            customer_image_name: customerImage.image_name,
            customer_image_type: customerImage.image_type,
            customer_image_size: customerImage.image_size,
          }
        : {}),
    };
  });
}

export async function attachAgentOverrides(supabase: SupabaseClient, rows: ChatMessage[]) {
  if (rows.length === 0) {
    return rows;
  }

  const ids = rows.map((row) => row.id);
  const [textResult, imageResult] = await Promise.all([
    supabase.from("message_agent_text").select("message_id, body").in("message_id", ids),
    supabase
      .from("message_agent_image")
      .select("message_id, image_path, image_name, image_type, image_size")
      .in("message_id", ids),
  ]);

  const textMap = new Map(
    ((textResult.data ?? []) as TextOverride[]).map((row) => [String(row.message_id), String(row.body)]),
  );
  const imageMap = new Map(((imageResult.data ?? []) as ImageOverride[]).map((row) => [String(row.message_id), row]));

  return rows.map((row) => {
    const agentBody = textMap.get(row.id);
    const agentImage = imageMap.get(row.id);
    return {
      ...row,
      ...(agentBody ? { agent_body: agentBody } : {}),
      ...(agentImage
        ? {
            agent_image_path: agentImage.image_path,
            agent_image_name: agentImage.image_name,
            agent_image_type: agentImage.image_type,
            agent_image_size: agentImage.image_size,
          }
        : {}),
    };
  });
}

export function displayImagePath(message: ChatMessage, viewerRole: SenderRole) {
  if (viewerRole === "visitor" && message.customer_image_path) {
    return message.customer_image_path;
  }

  if (viewerRole === "agent" && message.agent_image_path) {
    return message.agent_image_path;
  }

  return message.image_path;
}

export function displayImageName(message: ChatMessage, viewerRole: SenderRole) {
  if (viewerRole === "visitor" && message.customer_image_path) {
    return message.customer_image_name ?? message.image_name;
  }

  if (viewerRole === "agent" && message.agent_image_path) {
    return message.agent_image_name ?? message.image_name;
  }

  return message.image_name;
}

export async function flushMessageReleases(supabase: SupabaseClient) {
  await supabase.rpc("flush_message_releases");
}

export async function attachAllOverrides(supabase: SupabaseClient, rows: ChatMessage[]) {
  return attachAgentOverrides(supabase, await attachCustomerOverrides(supabase, rows));
}

export function messagePendingToVisitor(message: ChatMessage, now = Date.now()) {
  return (
    message.sender_role === "agent" &&
    Boolean(message.released_to_visitor_at) &&
    new Date(message.released_to_visitor_at!).getTime() > now
  );
}

export function messagePendingToAgent(message: ChatMessage, now = Date.now()) {
  return (
    message.sender_role === "visitor" &&
    Boolean(message.released_to_agent_at) &&
    new Date(message.released_to_agent_at!).getTime() > now
  );
}