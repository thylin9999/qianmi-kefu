import type { ChatMessage } from "@/lib/types";

export const IMAGE_BUCKET = "chat-images";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TEXT_LENGTH = 2000;

const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function validateImage(file: File): string | null {
  if (!imageExtensions[file.type]) {
    return "只支持 JPG、PNG、WEBP、GIF 图片。";
  }

  if (file.size <= 0) {
    return "这个图片文件是空的。";
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return "图片不能超过 5MB。";
  }

  return null;
}

export function imageExtension(type: string): string | null {
  return imageExtensions[type] ?? null;
}

function sameOutgoing(local: ChatMessage, server: ChatMessage) {
  if (local.conversation_id !== server.conversation_id || local.sender_role !== server.sender_role) {
    return false;
  }

  if (local.body && server.body === local.body) {
    return true;
  }

  return Boolean(
    local.image_name &&
      server.image_name === local.image_name &&
      server.image_size === local.image_size,
  );
}

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();

  for (const message of current) {
    byId.set(message.id, message);
  }

  for (const message of incoming) {
    byId.set(message.id, message);
  }

  const servers = [...byId.values()].filter((message) => !message.localStatus);
  const used = new Set<string>();

  for (const message of [...byId.values()]) {
    if (message.localStatus !== "pending") {
      continue;
    }

    const match = servers.find((server) => !used.has(server.id) && sameOutgoing(message, server));

    if (match) {
      used.add(match.id);
      byId.delete(message.id);
    }
  }

  return [...byId.values()].sort((left, right) => {
    const byTime = left.created_at.localeCompare(right.created_at);
    return byTime === 0 ? left.id.localeCompare(right.id) : byTime;
  });
}

export function oneRow<T>(data: T | T[] | null): T | null {
  if (!data) {
    return null;
  }

  return Array.isArray(data) ? (data[0] ?? null) : data;
}

export function formatTime(value: string, locale = "zh-CN"): string {
  return new Intl.DateTimeFormat(locale, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export const WAIT_WARN_MS = 5 * 60 * 1000;

export function elapsed(from: string, now: number) {
  const ms = Math.max(0, now - new Date(from).getTime());
  const minutes = Math.floor(ms / 60000);

  if (minutes < 1) {
    return { ms, unit: "just" as const, count: 0 };
  }

  if (minutes < 60) {
    return { ms, unit: "minutes" as const, count: minutes };
  }

  const hours = Math.floor(minutes / 60);

  if (hours < 24) {
    return { ms, unit: "hours" as const, count: hours };
  }

  return { ms, unit: "days" as const, count: Math.floor(hours / 24) };
}

export function formatListTime(
  value: string,
  locale = "zh-CN",
  format: "smart" | "time" | "datetime" = "smart",
): string {
  const date = new Date(value);

  if (format === "time") {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  if (format === "datetime") {
    return new Intl.DateTimeFormat(locale, {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  return new Intl.DateTimeFormat(locale, {
    month: "numeric",
    day: "numeric",
  }).format(date);
}

export function actionError(message: string): string {
  if (message.includes("IP_BANNED")) {
    return "当前网络已被限制，无法进入客服。";
  }

  if (message.includes("INVALID_IP")) {
    return "这个 IP 不能封禁。";
  }

  if (message.includes("OFFLINE")) {
    return "请先上线，再接入会话。";
  }

  if (message.includes("NOT_WAITING")) {
    return "这个会话已经不在待接待里。";
  }

  if (message.includes("NOT_ACTIVE")) {
    return "只能转接自己正在接待的会话。";
  }

  if (message.includes("NO_AGENT_ONLINE")) {
    return "没有其他客服在线，无法转接。";
  }

  if (message.includes("INVALID_NOTE")) {
    return "转接附言不能超过 200 个字。";
  }

  if (message.includes("NOT_PINNABLE")) {
    return "只能置顶自己正在接待的会话。";
  }

  if (message.includes("INVALID_ALIAS")) {
    return "内部称呼需要 1 到 20 个字。";
  }

  if (message.includes("AGENT_NOT_FOUND")) {
    return "这个客服已经不在列表里。";
  }

  if (message.includes("NOT_FOUND")) {
    return "这个会话已经不在列表里。";
  }

  if (message.includes("INVALID_DISPLAY_NAME")) {
    return "客户昵称需要 1 到 20 个字。";
  }

  if (message.includes("INVALID_ACCOUNT")) {
    return "登录账号用 4 到 20 位小写字母或数字，不能使用 admin。";
  }

  if (message.includes("INVALID_PASSWORD")) {
    return "密码需要 6 到 72 个字符。";
  }

  if (message.includes("AGENT_ACCOUNT")) {
    return "这个账号已经是客服，请到「客服管理」查看，不能再注册成管理员。";
  }

  if (message.includes("ACCOUNT_TAKEN")) {
    return "这个登录账号已经有人用了。";
  }

  if (message.includes("CANNOT_DELETE_SELF")) {
    return "不能删除当前登录的管理员。";
  }

  if (message.includes("DISABLED")) {
    return "这个客服账号已停用。";
  }

  if (message.includes("CANNOT_DELETE_CHATS")) {
    return "总控没有给你删除会话的权限。";
  }

  if (message.includes("INVALID_TITLE")) {
    return "客户页标题需要 1 到 40 个字。";
  }

  if (message.includes("INVALID_WELCOME")) {
    return "接入前的话不能超过 200 个字。";
  }

  if (message.includes("INVALID_OFFLINE")) {
    return "没人在线时的话不能超过 200 个字。";
  }

  if (message.includes("INVALID_NOTICE")) {
    return "给客服的公告不能超过 200 个字。";
  }

  if (message.includes("INVALID_INTERNAL")) {
    return "内部姓名需要 1 到 20 个字。";
  }

  if (message.includes("INVALID_NAME")) {
    return "昵称需要 1 到 40 个字。";
  }

  if (message.includes("INVALID_BODY")) {
    return "消息需要 1 到 2000 个字。";
  }

  if (message.includes("CANNOT_EDIT")) {
    return "只能修改自己正在接待的文字消息。";
  }

  if (message.includes("NOT_SUPERVISOR")) {
    return "没有权限执行这个操作。";
  }

  if (message.includes("CANNOT_SUPERVISE")) {
    return "只能改客服发出的文字。图片和客户发的消息不能改。";
  }

  if (message.includes("NO_PROFILE")) {
    return "还没有这个客服的资料。请先执行数据库迁移。";
  }

  if (visitorIdentityMissing(message)) {
    return "访客身份失效了，请刷新页面。";
  }

  if (message.includes("anonymous") || message.includes("Anonymous")) {
    return "访客身份没有打开。请在 Supabase → Authentication → Providers 里启用 Anonymous。";
  }

  if (
    message.toLowerCase().includes("mime") ||
    message.toLowerCase().includes("content type")
  ) {
    return "只支持 JPG、PNG、WEBP、GIF 图片。";
  }

  if (
    message.toLowerCase().includes("size") ||
    message.toLowerCase().includes("too large") ||
    message.toLowerCase().includes("payload")
  ) {
    return "图片不能超过 5MB。";
  }

  if (
    message.toLowerCase().includes("row-level security") ||
    message.toLowerCase().includes("permission") ||
    message.includes("42501")
  ) {
    return "没有权限完成这个操作。客服可能还没接入。";
  }

  if (message.includes("conversation_inbox") || message.includes("42P01")) {
    return "数据库迁移还没执行完。请按顺序执行 001、002、003。";
  }

  return message;
}

export function visitorIdentityMissing(message: string) {
  const text = message.toLowerCase();

  return (
    text.includes("conversations_visitor_id_fkey") ||
    text.includes("user from sub claim") ||
    text.includes("user_not_found") ||
    text.includes("user not found") ||
    text.includes("refresh_token_not_found") ||
    text.includes("session missing") ||
    text.includes("invalid claim")
  );
}

export function previewText(body: string | null, imagePath: string | null): string {
  if (body) {
    return body;
  }

  if (imagePath) {
    return "[图片]";
  }

  return "还没有消息";
}
