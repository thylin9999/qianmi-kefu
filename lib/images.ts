import type { SupabaseClient } from "@supabase/supabase-js";
import { IMAGE_BUCKET, imageExtension, validateImage } from "@/lib/chat";
import { displayImagePath } from "@/lib/message-overrides";
import type { ChatMessage, SenderRole } from "@/lib/types";

export async function uploadChatImage(
  client: SupabaseClient,
  conversationId: string,
  file: File,
): Promise<{ path: string } | { error: string }> {
  const invalid = validateImage(file);

  if (invalid) {
    return { error: invalid };
  }

  const extension = imageExtension(file.type);

  if (!extension) {
    return { error: "只支持 JPG、PNG、WEBP、GIF 图片。" };
  }

  const path = `${conversationId.toLowerCase()}/${crypto.randomUUID()}.${extension}`;
  const { error } = await client.storage.from(IMAGE_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    return { error: error.message };
  }

  return { path };
}

export async function signImagePaths(
  client: SupabaseClient,
  messages: ChatMessage[],
  viewerRole?: SenderRole,
): Promise<Record<string, string | null>> {
  const images = messages.filter((message) =>
    viewerRole ? displayImagePath(message, viewerRole) : message.image_path,
  );
  const entries = await Promise.all(
    images.map(async (message) => {
      const path = viewerRole ? displayImagePath(message, viewerRole) : message.image_path;
      if (!path) {
        return [message.id, null] as const;
      }

      if (path.startsWith("blob:") || path.startsWith("http://") || path.startsWith("https://")) {
        return [message.id, path] as const;
      }

      const { data, error } = await client.storage
        .from(IMAGE_BUCKET)
        .createSignedUrl(path, 60 * 60);

      if (error || !data?.signedUrl) {
        return [message.id, null] as const;
      }

      return [message.id, data.signedUrl] as const;
    }),
  );

  return Object.fromEntries(entries);
}
