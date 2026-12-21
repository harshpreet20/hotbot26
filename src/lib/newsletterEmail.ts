import { Resend } from "resend";
import { signValue, verifyValue } from "@/lib/linkSigning";
import type { NewsletterSubscriber } from "@/types/dashboard";
import { sb, isSupabaseEnabled } from "@/lib/supabase";

const SITE_URL   = process.env.NEXT_PUBLIC_SITE_URL ?? "https://hotbotstudios.com";
const FROM_NAME  = process.env.RESEND_FROM_NAME     ?? "HotBot Studios";
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL    ?? "noreply@hotbotstudios.com";

export function isNewsletterEmailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

/**
 * Unsubscribe token: base64url(email) + "." + HMAC. The old format was the
 * bare base64 of the address, so anyone could unsubscribe anyone.
 * Tokens in newsletters sent before this change have no signature; they keep
 * working unless REJECT_LEGACY_UNSUB_TOKENS=true, so those readers can still opt out.
 */
export function unsubToken(email: string): string {
  const e = email.toLowerCase();
  const body = Buffer.from(e).toString("base64url");
  const sig = signValue("unsub", e);
  return sig ? `${body}.${sig}` : body;
}

export function emailFromToken(token: string): string | null {
  const [body, sig] = token.split(".");
  let email: string;
  try { email = Buffer.from(body, "base64url").toString("utf-8").toLowerCase(); }
  catch { return null; }
  if (!email.includes("@")) return null;
  if (sig) return verifyValue("unsub", email, sig) ? email : null;
  return process.env.REJECT_LEGACY_UNSUB_TOKENS === "true" ? null : email;
}

export function generateNewsletterHtml(
  subject: string,
  bodyHtml: string,
  subscriberName: string,
  subscriberEmail: string,
  logId?: string,
): string {
  const token      = unsubToken(subscriberEmail);
  const unsubUrl   = `${SITE_URL}/api/forms/newsletter/unsubscribe?token=${token}`;
  const pixelUrl   = logId ? `${SITE_URL}/api/track/pixel?id=${logId}` : null;
  const greeting   = subscriberName
    ? `Hi ${subscriberName.split(" ")[0]},`
    : "Hi there,";

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#0f0f1a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f0f1a;padding:40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
        <tr><td style="background:linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,#4c1d95 100%);padding:32px 40px;border-radius:16px 16px 0 0;">
          <table cellpadding="0" cellspacing="0" role="presentation" style="margin-bottom:12px;"><tr>
            <td><img src="${SITE_URL}/logos/brand-logo.png" width="160" height="40" alt="${FROM_NAME}" style="display:block;border:0;outline:none;text-decoration:none;" /></td>
          </tr></table>
          <p style="margin:0 0 4px;color:#a5b4fc;font-size:11px;letter-spacing:3px;text-transform:uppercase;font-weight:600;">Newsletter</p>
          <p style="margin:0;color:#818cf8;font-size:13px;">AI Automation &amp; Digital Marketing</p>
        </td></tr>
        <tr><td style="background:#1e1b4b;padding:16px 40px;border-bottom:1px solid #312e81;">
          <h2 style="margin:0;color:#e0e7ff;font-size:18px;font-weight:700;">${subject}</h2>
        </td></tr>
        <tr><td style="background:#ffffff;padding:36px 40px;">
          <p style="margin:0 0 20px;font-size:15px;font-weight:600;color:#111827;">${greeting}</p>
          <div style="font-size:14px;color:#374151;line-height:1.8;">
            ${bodyHtml}
          </div>
          <div style="margin-top:36px;text-align:center;">
            <a href="${SITE_URL}" style="display:inline-block;padding:13px 32px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.3px;">
              Visit HotBot Studios →
            </a>
          </div>
        </td></tr>
        <tr><td style="background:#f8fafc;padding:20px 40px;border-radius:0 0 16px 16px;border-top:1px solid #e5e7eb;">
          <p style="margin:0 0 8px;font-size:12px;color:#9ca3af;text-align:center;">
            <strong style="color:#6366f1;">${FROM_NAME}</strong> · AI Automation Agency<br>
            <a href="${SITE_URL}" style="color:#9ca3af;text-decoration:none;">${SITE_URL.replace(/^https?:\/\//, "")}</a>
          </p>
          <p style="margin:0;font-size:11px;color:#d1d5db;text-align:center;">
            You're receiving this because you subscribed at ${SITE_URL.replace(/^https?:\/\//, "")}.<br>
            <a href="${unsubUrl}" style="color:#9ca3af;text-decoration:underline;">Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
  ${pixelUrl ? `<img src="${pixelUrl}" width="1" height="1" style="display:block;border:0;outline:none;text-decoration:none;" alt="" />` : ""}
</body>
</html>`;
}

function wrapLinks(html: string, logId: string): string {
  return html.replace(/(<a\s[^>]*href=")([^"]+)(")/gi, (match, pre, href, post) => {
    if (href.startsWith("mailto:") || href.startsWith("tel:") || href.includes("/api/track/")) {
      return match;
    }
    const tracked = `${SITE_URL}/api/track/click?id=${logId}&url=${encodeURIComponent(href)}`;
    return `${pre}${tracked}${post}`;
  });
}

export interface SendNewsletterResult {
  sent:   number;
  failed: number;
  errors: { email: string; error: string }[];
}

export async function sendNewsletter(
  subject: string,
  bodyHtml: string,
  subscribers: NewsletterSubscriber[],
): Promise<SendNewsletterResult> {
  const result: SendNewsletterResult = { sent: 0, failed: 0, errors: [] };
  if (!isNewsletterEmailConfigured() || !subscribers.length) return result;

  const resend = new Resend(process.env.RESEND_API_KEY);

  for (const sub of subscribers) {
    // Pre-insert log row to get id for tracking pixel
    let logId: string | undefined;
    if (isSupabaseEnabled()) {
      const { data: logRow } = await sb().from("email_logs").insert({
        to_email:    sub.email,
        subject,
        email_type:  "newsletter",
        status:      "queued",
        metadata:    { name: sub.name },
        entity_type: "newsletter",
        entity_id:   sub.email,
      }).select("id").single();
      logId = logRow?.id as string | undefined;
    }

    const unsubUrl = `${SITE_URL}/api/forms/newsletter/unsubscribe?token=${unsubToken(sub.email)}`;
    let html       = generateNewsletterHtml(subject, bodyHtml, sub.name, sub.email, logId);
    if (logId) html = wrapLinks(html, logId);

    const { data, error } = await resend.emails.send({
      from:    `${FROM_NAME} <${FROM_EMAIL}>`,
      to:      sub.email,
      subject,
      text:    `${subject}\n\nVisit ${SITE_URL} for the full newsletter.\n\nUnsubscribe: ${unsubUrl}`,
      html,
    });

    if (error) {
      const errMsg = JSON.stringify(error);
      console.error("[newsletter] Resend error for", sub.email, errMsg);
      if (logId && isSupabaseEnabled()) {
        await sb().from("email_logs").update({ status: "failed", last_event: "api_error", metadata: { error } }).eq("id", logId);
      }
      result.failed++;
      result.errors.push({ email: sub.email, error: errMsg });
    } else {
      if (logId && isSupabaseEnabled()) {
        await sb().from("email_logs").update({
          resend_id:  data?.id ?? null,
          status:     "sent",
          sent_at:    new Date().toISOString(),
          last_event: "sent",
        }).eq("id", logId);
      }
      result.sent++;
    }
  }

  return result;
}
