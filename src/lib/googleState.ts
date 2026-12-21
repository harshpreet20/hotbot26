export const GOOGLE_NONCE_COOKIE = "g_oauth_nonce";
const DEFAULT_RETURN = "/enter/backdrop/dashboard/meetings";

/** Only same-site absolute paths; blocks "//evil.com", "/\\evil.com" and full URLs. */
export function safeReturnPath(p: string | null | undefined): string {
  if (!p || !p.startsWith("/") || p.startsWith("//") || p.startsWith("/\\") || /[\r\n]/.test(p)) {
    return DEFAULT_RETURN;
  }
  return p;
}
