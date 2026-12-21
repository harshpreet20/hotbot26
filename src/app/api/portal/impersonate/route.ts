import { NextRequest, NextResponse } from "next/server";
import { sb, isSupabaseEnabled } from "@/lib/supabase";
import { createPortalSession, cachePortalSession, resolvePortalClient, PortalUser } from "@/lib/portalAuth";
import { redeemImpersonationToken } from "@/lib/portalImpersonation";

const COOKIE_NAME = "portal_session";
const MAX_AGE = 2 * 60 * 60; // 2-hour impersonation session

// GET — exchange impersonation token for a portal session
export async function GET(req: NextRequest): Promise<NextResponse> {
  const t = new URL(req.url).searchParams.get("t");
  if (!t) {
    return NextResponse.redirect(new URL("/portal/login", req.url));
  }

  const clientEmail = redeemImpersonationToken(t);
  if (!clientEmail) {
    return NextResponse.redirect(new URL("/portal/login?error=expired", req.url));
  }

  if (!isSupabaseEnabled()) {
    return NextResponse.redirect(new URL("/portal/login", req.url));
  }

  // Look up the client_user
  const { data: userRow } = await sb()
    .from("client_users")
    .select("id, client_id, email, name, role")
    .eq("email", clientEmail)
    .eq("is_active", true)
    .single();

  if (!userRow) {
    return NextResponse.redirect(new URL("/portal/login", req.url));
  }

  const client = await resolvePortalClient(userRow.client_id as string);
  if (!client) {
    return NextResponse.redirect(new URL("/portal/login?error=unlinked", req.url));
  }

  const sessionToken = await createPortalSession(userRow.id as string);
  const portalUser: PortalUser = {
    id:        userRow.id as string,
    clientId:  client.clientId,
    clientRef: client.clientRef,
    email:     userRow.email as string,
    name:      userRow.name as string,
    role:      (userRow.role as string) ?? "client",
  };
  cachePortalSession(sessionToken, portalUser, Date.now() + MAX_AGE * 1000);

  const res = NextResponse.redirect(new URL("/portal/dashboard", req.url));
  res.cookies.set(COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return res;
}
