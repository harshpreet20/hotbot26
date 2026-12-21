import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { getAuthUrl } from "@/lib/googleAuth";
import { signValue } from "@/lib/linkSigning";
import { safeReturnPath, GOOGLE_NONCE_COOKIE } from "@/lib/googleState";

// GET /api/auth/google?returnTo=<path>
// Starts the Google OAuth2 flow for the signed-in dashboard user.
//
// The OAuth `state` used to carry the user's session token in readable form
// (it ends up in Google's and the browser's history). It now carries only the
// user id, a return path and an expiry, signed, plus a nonce that must match a
// short-lived cookie, which ties the callback to this browser.
export async function GET(req: NextRequest) {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json(
      { error: "Google OAuth not configured — set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET" },
      { status: 503 },
    );
  }

  const nonce    = crypto.randomBytes(16).toString("base64url");
  const payload  = Buffer.from(JSON.stringify({
    u: session.userId,
    r: safeReturnPath(req.nextUrl.searchParams.get("returnTo")),
    x: Date.now() + 10 * 60_000,
    n: nonce,
  })).toString("base64url");
  const sig = signValue("google-oauth", payload);
  if (!sig) {
    return NextResponse.json({ error: "Set INTERNAL_SECRET (or LINK_SIGNING_SECRET) to connect Google" }, { status: 503 });
  }

  const res = NextResponse.redirect(getAuthUrl(`${payload}.${sig}`));
  res.cookies.set(GOOGLE_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "lax",
    path:     "/api/auth/google",
    maxAge:   600,
  });
  return res;
}
