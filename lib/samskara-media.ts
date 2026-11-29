import type { SupabaseClient } from "@supabase/supabase-js";

export const SAMSKARA_BUCKET = "samskara-media";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

export type MediaType = "image" | "video";

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

/**
 * Checks type and size before upload. The storage bucket and the
 * samskara_media table check the same limits again on the server.
 */
export function checkMediaFile(file: File): { ok: true; mediaType: MediaType; ext: string } | { ok: false; message: string } {
  const type = file.type;
  const isImage = (IMAGE_TYPES as readonly string[]).includes(type);
  const isVideo = (VIDEO_TYPES as readonly string[]).includes(type);
  if (!isImage && !isVideo) return { ok: false, message: "Please choose a JPG, PNG, WebP or GIF image, or an MP4, WebM or MOV video." };
  if (file.size === 0) return { ok: false, message: "That file is empty. Please choose another one." };
  if (isImage && file.size > MAX_IMAGE_BYTES) return { ok: false, message: `Images can be up to ${formatBytes(MAX_IMAGE_BYTES)}. This one is ${formatBytes(file.size)}.` };
  if (isVideo && file.size > MAX_VIDEO_BYTES) return { ok: false, message: `Videos can be up to ${formatBytes(MAX_VIDEO_BYTES)}. This one is ${formatBytes(file.size)}. Try trimming or compressing it.` };
  return { ok: true, mediaType: isImage ? "image" : "video", ext: EXT[type] };
}

/** Event cover images: images only, same size limit. */
export function checkEventImage(file: File) {
  const r = checkMediaFile(file);
  if (r.ok && r.mediaType !== "image") return { ok: false as const, message: "Event images must be a JPG, PNG, WebP or GIF image." };
  return r;
}

export type SamskaraMediaRow = {
  id: string;
  media_type: MediaType;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  caption: string;
  alt_text: string | null;
  description: string | null;
  event_name: string | null;
  status: "pending" | "approved" | "rejected" | "removed";
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export const MEDIA_COLUMNS = "id,media_type,storage_path,mime_type,size_bytes,caption,alt_text,description,event_name,status,rejection_reason,reviewed_at,created_at";

export const STATUS_LABEL: Record<SamskaraMediaRow["status"], string> = {
  pending: "Waiting for review",
  approved: "Approved · in the gallery",
  rejected: "Not approved",
  removed: "Removed from the gallery",
};

/** Signed URLs for a list of storage paths, keyed by path. Paths the viewer may not read are left out. */
export async function signedUrls(
  client: SupabaseClient,
  paths: string[],
  expiresIn = 3600,
): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {};
  const { data } = await client.storage.from(SAMSKARA_BUCKET).createSignedUrls(unique, expiresIn);
  return Object.fromEntries((data ?? []).filter((d) => d.path && d.signedUrl && !d.error).map((d) => [d.path as string, d.signedUrl as string]));
}
