import type { VisitorInfo } from "@/lib/visitor-info";

export type ConversationStatus = "waiting" | "active";
export type SenderRole = "visitor" | "agent";

export type Conversation = {
  id: string;
  visitor_id: string;
  visitor_name: string;
  status: ConversationStatus;
  agent_id: string | null;
  agent_name?: string | null;
  created_at: string;
  updated_at: string;
  accepted_at?: string | null;
  transfer_from?: string | null;
  transfer_note?: string | null;
  pinned_at?: string | null;
  alias_name?: string | null;
  visitor_info?: VisitorInfo | null;
};

export type ConversationInbox = Conversation & {
  last_body: string | null;
  last_image_path: string | null;
  last_sender_role: SenderRole | null;
  last_message_at: string | null;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role: SenderRole;
  body: string | null;
  image_path: string | null;
  image_name: string | null;
  image_type: string | null;
  image_size: number | null;
  created_at: string;
  edited_at?: string | null;
  customer_body?: string | null;
  agent_body?: string | null;
  customer_image_path?: string | null;
  customer_image_name?: string | null;
  customer_image_type?: string | null;
  customer_image_size?: number | null;
  agent_image_path?: string | null;
  agent_image_name?: string | null;
  agent_image_type?: string | null;
  agent_image_size?: number | null;
  released_to_visitor_at?: string;
  released_to_agent_at?: string;
  /** 本机先上屏：成功前不单独提示，失败后标在这条消息上。 */
  localStatus?: "pending" | "failed";
};
