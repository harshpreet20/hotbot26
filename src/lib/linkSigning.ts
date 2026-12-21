import crypto from "crypto";

/**
 * HMAC signing for links we put in emails (click-tracking redirects and
 * unsubscribe tokens), so they cannot be forged for other URLs or addresses.
 *
 * Key: LINK_SIGNING_SECRET, else INTERNAL_SECRET, else AUTH_SECRET.
 * With no key configured, signing returns "" and verification fails, so
 * callers fall back to their safe behaviour.
 */
function key(): string | null {
  return process.env.LINK_SIGNING_SECRET || process.env.INTERNAL_SECRET || process.env.AUTH_SECRET || null;
}

export function signValue(purpose: string, value: string): string {
  const k = key();
  if (!k) return "";
  return crypto.createHmac("sha256", k).update(`${purpose}\n${value}`).digest("base64url").slice(0, 32);
}

export function verifyValue(purpose: string, value: string, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const expected = signValue(purpose, value);
  if (!expected) return false;
  const a = Buffer.from(expected), b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
