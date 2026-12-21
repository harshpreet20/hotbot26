import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/dashboardAuth";
import { sb, isSupabaseEnabled } from "@/lib/supabase";

// GET /api/dashboard/analytics/live?since=<ISO>
// Recent page views and events for the analytics "live" feed. The page used to
// read these tables from the browser with the public anon key, which meant the
// tables had to be readable by anyone holding that key. They are now locked to
// the server, and the feed comes through here with the same roles as the
// analytics dashboard.
export async function GET(req: NextRequest) {
  const session = await requireRole(req, "super_admin", "admin");
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isSupabaseEnabled()) return NextResponse.json({ pageViews: [], events: [] });

  const raw = req.nextUrl.searchParams.get("since") ?? "";
  const sinceMs = Date.parse(raw);
  // Bound the window: at most the last hour, never in the future.
  const since = new Date(
    Number.isFinite(sinceMs) ? Math.min(Math.max(sinceMs, Date.now() - 3_600_000), Date.now()) : Date.now() - 60_000,
  ).toISOString();

  const [pv, ev] = await Promise.all([
    sb().from("site_page_views").select("id, session_id, page, created_at")
      .gt("created_at", since).order("created_at", { ascending: false }).limit(10),
    sb().from("site_events").select("id, session_id, event_name, page, created_at")
      .gt("created_at", since).order("created_at", { ascending: false }).limit(10),
  ]);

  return NextResponse.json({ pageViews: pv.data ?? [], events: ev.data ?? [] });
}
