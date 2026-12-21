import { NextRequest, NextResponse } from "next/server";
import { readAll } from "@/lib/store";
import { rateLimitResponse } from "@/lib/rateLimit";
import { requireAuth } from "@/lib/dashboardAuth";
import type { Invoice } from "@/types/dashboard";

/**
 * Public endpoint - no auth required.
 * Returns a sanitized invoice by ID for client-facing sharing / preview.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  // The id is the share secret (timestamp + random bytes). Rate limit lookups
  // so ids cannot be enumerated.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const limited = await rateLimitResponse(ip, "invoice-view", { limit: 30, windowMs: 10 * 60_000 });
  if (limited) return limited;

  const invoices = await readAll<Invoice>("invoices");
  const inv = invoices.find((i) => i.id === id);
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Drafts are not shared yet; only staff may preview them.
  if (inv.status === "draft" && !(await requireAuth(req))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Strip internal-only fields before sending to public
  const { createdBy, lastUpdatedBy, leadId, ...safe } = inv;
  void createdBy; void lastUpdatedBy; void leadId;

  return NextResponse.json({ invoice: safe });
}
