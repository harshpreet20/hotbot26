import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { sessionPermissions } from "@/lib/agents/accessControl";
import { readAll } from "@/lib/store";
import { buildWorkItems } from "@/lib/work/items";
import type { Client, CRMTask, Invoice, Meeting, Permission, Project, Ticket } from "@/types/dashboard";

export const dynamic = "force-dynamic";

const has = (perms: Permission[], ...want: Permission[]) => want.some((p) => perms.includes(p));

async function safe<T>(table: string): Promise<T[]> {
  try { return await readAll<T>(table); } catch (err) {
    console.error(`[work] failed to read ${table}:`, err);
    return [];
  }
}

/**
 * GET /api/dashboard/work — the Jira-style board feed.
 *
 * Merges tickets, tasks, projects, meetings and invoices into work items.
 * Each source is included only when the user holds its module permission
 * (role defaults + Users-panel grants/revokes), mirroring the source APIs.
 *
 * Query: ?client=<clients.id>  limit to one client (client 360 view)
 *        ?done=<days>          how far back to keep finished items (default 30, max 365)
 */
export async function GET(req: NextRequest) {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { permissions } = await sessionPermissions(session);
  const can = {
    tickets:  has(permissions, "tickets:read", "tickets:write"),
    tasks:    has(permissions, "crm:read", "tickets:read", "invoice:read"),
    projects: has(permissions, "crm:read"),
    meetings: has(permissions, "crm:read"),
    invoices: has(permissions, "invoice:read"),
    moveProjects: has(permissions, "crm:write"),
  };
  if (!can.tickets && !can.tasks && !can.projects && !can.invoices) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url      = new URL(req.url);
  const clientId = url.searchParams.get("client") || "";
  const doneDays = Math.min(365, Math.max(1, Number(url.searchParams.get("done")) || 30));

  const [clients, tickets, tasks, projects, meetings, invoices] = await Promise.all([
    safe<Client>("clients"),
    can.tickets  ? safe<Ticket>("tickets")    : Promise.resolve([]),
    can.tasks    ? safe<CRMTask>("crm_tasks") : Promise.resolve([]),
    // Projects are also needed to attach tasks/meetings to a client.
    can.projects || can.tasks || can.meetings ? safe<Project>("projects") : Promise.resolve([]),
    can.meetings ? safe<Meeting>("meetings")  : Promise.resolve([]),
    can.invoices ? safe<Invoice>("invoices")  : Promise.resolve([]),
  ]);

  let items = buildWorkItems({
    clients,
    tickets,
    tasks,
    projects: can.projects ? projects : [],
    meetings,
    invoices,
    doneWindowDays: doneDays,
  });

  // Tasks/meetings still need project names even if projects aren't shown.
  if (!can.projects && projects.length) {
    const byId = new Map(projects.map((p) => [p.id, p]));
    items = items.map((i) => (i.projectId && !i.projectName ? { ...i, projectName: byId.get(i.projectId)?.name } : i));
  }

  if (clientId) items = items.filter((i) => i.clientId === clientId);

  // Client filter options: everyone with crm:read sees the full list, others
  // only the clients that appear on items they can already see.
  const visible = new Set(items.map((i) => i.clientId).filter(Boolean) as string[]);
  const clientOptions = clients
    .filter((c) => can.projects || visible.has(c.id))
    .map((c) => ({ id: c.id, name: c.company || c.name, ref: c.clientId }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const assignees = Array.from(new Set(items.map((i) => i.assignee).filter(Boolean) as string[])).sort();

  return NextResponse.json(
    { items, clients: clientOptions, assignees, can, me: session.username },
    { headers: { "Cache-Control": "no-store" } },
  );
}
