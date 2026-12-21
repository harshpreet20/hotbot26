import { NextRequest, NextResponse } from "next/server";
import { verifyValue } from "@/lib/linkSigning";
import { safeReturnPath, GOOGLE_NONCE_COOKIE } from "@/lib/googleState";
import { exchangeCode, saveGoogleToken } from "@/lib/googleAuth";

// GET /api/auth/google/callback — Google OAuth2 callback
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code  = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  if (error || !code || !state) {
    return NextResponse.redirect(
      new URL(`/enter/backdrop/dashboard/meetings?google_error=${encodeURIComponent(error ?? "cancelled")}`, req.url),
    );
  }

  // Verify the signed state, its expiry, and the nonce cookie set when the
  // flow started in this browser.
  const [payload, sig] = state.split(".");
  let decoded: { u?: string; r?: string; x?: number; n?: string } = {};
  try {
    if (!payload || !verifyValue("google-oauth", payload, sig)) throw new Error("bad signature");
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return NextResponse.redirect(new URL("/enter/backdrop/dashboard/meetings?google_error=invalid_state", req.url));
  }
  const nonceCookie = req.cookies.get(GOOGLE_NONCE_COOKIE)?.value;
  if (!decoded.u || !decoded.x || decoded.x < Date.now() || !decoded.n || decoded.n !== nonceCookie) {
    return NextResponse.redirect(new URL("/enter/backdrop/dashboard/meetings?google_error=invalid_state", req.url));
  }
  const returnTo = safeReturnPath(decoded.r);
  const session = { userId: decoded.u };

  try {
    const data = await exchangeCode(code);
    await saveGoogleToken(session.userId, data);
    const res = NextResponse.redirect(new URL(`${returnTo}?google_connected=1`, req.url));
    res.cookies.set(GOOGLE_NONCE_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  } catch (err) {
    console.error("[google/callback] token exchange error:", err);
    return NextResponse.redirect(
      new URL(`${returnTo}?google_error=exchange_failed`, req.url),
    );
  }
}
