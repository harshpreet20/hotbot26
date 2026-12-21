import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { sessionPermissions } from "@/lib/agents/accessControl";

export const dynamic = "force-dynamic";

/** GET — the signed-in team member's role and effective permissions. */
export async function GET(req: NextRequest) {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { permissions, grants } = await sessionPermissions(session);
  return NextResponse.json(
    { username: session.username, role: session.role, permissions, grants },
    { headers: { "Cache-Control": "no-store" } },
  );
}
