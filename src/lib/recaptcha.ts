/**
 * Shared reCAPTCHA v3 check for public forms.
 *
 * - No RECAPTCHA_SECRET_KEY on the server: checking is off (local dev).
 * - Site key configured but the request carries no token: rejected. The old
 *   per-route helpers let a missing token through, which meant any script
 *   could skip the check by simply not sending one.
 * - Google unreachable: allowed, so an outage on their side does not take
 *   every form on the site down with it. Rate limits still apply.
 */
const MIN_SCORE = 0.4;

export async function verifyRecaptcha(token: string | null | undefined, minScore = MIN_SCORE): Promise<boolean> {
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret) return true;
  if (!token) return !process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
  try {
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }).toString(),
    });
    const d = await res.json() as { success?: boolean; score?: number };
    return !!d.success && (d.score ?? 0) >= minScore;
  } catch {
    return true;
  }
}
