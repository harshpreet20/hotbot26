import crypto from "crypto";

/**
 * One-time portal impersonation tokens.
 *
 * The token is signed (HMAC-SHA256 with INTERNAL_SECRET) instead of being kept
 * in a per-process Map, so the admin route that issues it and the portal route
 * that redeems it do not have to land on the same serverless instance. It also
 * removes the old server-to-itself fetch, which built its URL from the request's
 * Host header and could be pointed at another host together with the secret.
 */

const TTL_MS = 60_000;
// Best-effort replay guard within one instance; the 60 s expiry bounds the rest.
const redeemed = new Map<string, number>();

function secret(): string | null {
  const s = process.env.INTERNAL_SECRET;
  return s && s.length >= 16 ? s : null;
}

function sign(payload: string, key: string): string {
  return crypto.createHmac("sha256", key).update(payload).digest("base64url");
}

export function issueImpersonationToken(clientEmail: string): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(
    JSON.stringify({ e: clientEmail, x: Date.now() + TTL_MS, n: crypto.randomUUID() })
  ).toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

export function redeemImpersonationToken(token: string): string | null {
  const key = secret();
  if (!key || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;

  let data: { e?: unknown; x?: unknown; n?: unknown };
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof data.e !== "string" || typeof data.x !== "number" || typeof data.n !== "string") return null;
  const now = Date.now();
  if (data.x < now) return null;

  for (const [n, exp] of redeemed) if (exp < now) redeemed.delete(n);
  if (redeemed.has(data.n)) return null;
  redeemed.set(data.n, data.x);
  return data.e;
}
