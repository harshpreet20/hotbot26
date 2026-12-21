import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { sb, isSupabaseEnabled } from "@/lib/supabase";
import { issueImpersonationToken } from "@/lib/portalImpersonation";

export async function POST(req: NextRequest) {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "super_admin") {
    return NextResponse.json({ error: "Super admin only" }, { status: 403 });
  }

  const { clientEmail } = await req.json() as { clientEmail?: string };
  if (!clientEmail) return NextResponse.json({ error: "clientEmail required" }, { status: 400 });

  if (!isSupabaseEnabled()) {
    return NextResponse.json({ error: "Supabase required for impersonation" }, { status: 503 });
  }

  // Verify the client_user exists and is active
  const { data: userRow } = await sb()
    .from("client_users")
    .select("id, email, name")
    .eq("email", clientEmail.toLowerCase().trim())
    .eq("is_active", true)
    .single();

  if (!userRow) {
    return NextResponse.json({ error: "Client portal account not found" }, { status: 404 });
  }

  const token = issueImpersonationToken(userRow.email as string);
  if (!token) {
    return NextResponse.json({ error: "INTERNAL_SECRET is not configured" }, { status: 503 });
  }

  return NextResponse.json({ token, redirectUrl: `/portal/impersonate?t=${encodeURIComponent(token)}` });
}
