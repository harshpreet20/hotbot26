import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { sessionCanAny } from "@/lib/agents/accessControl";
import { readAll } from "@/lib/store";
import type { ChatSession } from "@/types/dashboard";

export async function GET(req: NextRequest) {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await sessionCanAny(session, ["crm:read", "tickets:read"]))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ sessions: await readAll<ChatSession>("chats") });
}
