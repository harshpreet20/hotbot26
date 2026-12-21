import { NextRequest, NextResponse } from "next/server";
import { hasServiceSecret } from "@/lib/dashboardAuth";
import { triggerN8n } from "@/lib/n8n";

export async function POST(req: NextRequest) {
  // Server-to-server only: nothing on the website calls these routes, and
  // unauthenticated they let anyone trigger n8n workflows (including outbound calls).
  if (!hasServiceSecret(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await req.json();
    // Fire and forget — don't block the user
    triggerN8n("analytics", {
      event: body.event,
      properties: body.properties || {},
      userAgent: req.headers.get("user-agent") || "",
      referer: req.headers.get("referer") || "",
    }).catch(() => {}); // Silent fail

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
