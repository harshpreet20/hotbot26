import { sb, isSupabaseEnabled } from "@/lib/supabase";

/**
 * Files in client-files and meeting-files used to be handed out as permanent
 * public URLs, so "admin only" files were readable by anyone with the link.
 * Listing endpoints now return short-lived signed URLs instead. This works for
 * public and private buckets alike, so the buckets can be switched to private
 * after this code is deployed without breaking anything.
 */
const SIGNED_TTL_SECONDS = 60 * 60;

/** Storage path from a stored public/signed URL for `bucket`, or null if it is not one. */
export function storagePath(bucket: string, stored: string | undefined | null): string | null {
  if (!stored) return null;
  const m = stored.match(new RegExp(`/storage/v1/object/(?:public|sign)/${bucket}/([^?]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Replace each record's fileUrl with a signed URL when it points into `bucket`. */
export async function withSignedUrls<T extends { fileUrl: string }>(bucket: string, records: T[]): Promise<T[]> {
  if (!isSupabaseEnabled() || records.length === 0) return records;
  const paths = records.map((r) => storagePath(bucket, r.fileUrl));
  const wanted = paths.filter((p): p is string => !!p);
  if (wanted.length === 0) return records;

  const { data, error } = await sb().storage.from(bucket).createSignedUrls(wanted, SIGNED_TTL_SECONDS);
  if (error || !data) return records.map((r, i) => (paths[i] ? { ...r, fileUrl: "" } : r));
  const byPath = new Map(data.map((d) => [d.path ?? "", d.signedUrl ?? ""]));
  return records.map((r, i) => (paths[i] ? { ...r, fileUrl: byPath.get(paths[i]!) ?? "" } : r));
}
