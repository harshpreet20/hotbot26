/**
 * Work items — one Jira-style shape for everything the team tracks for a
 * client: tickets, tasks, projects, meetings and invoices.
 *
 * Pure functions only (no I/O) so they can be unit-tested.
 */
import type { Client, CRMTask, Invoice, Meeting, Project, Ticket } from "@/types/dashboard";

export type WorkType   = "ticket" | "task" | "project" | "meeting" | "invoice";
export type WorkColumn = "todo" | "in_progress" | "waiting" | "done";

export interface WorkItem {
  id: string;
  key: string;            // e.g. TKT-0042, INV-0007, TASK-3F2A
  type: WorkType;
  title: string;
  column: WorkColumn;
  status: string;         // raw status of the source record
  priority?: string;
  assignee?: string;
  clientId?: string;      // clients.id (uuid) when resolvable
  clientName?: string;
  projectId?: string;
  projectName?: string;
  dueDate?: string;
  overdue?: boolean;
  amount?: number;
  currency?: string;
  internal?: boolean;
  updatedAt: string;
  href: string;           // admin page that owns this record
}

export const WORK_COLUMNS: { id: WorkColumn; label: string }[] = [
  { id: "todo",        label: "To do" },
  { id: "in_progress", label: "In progress" },
  { id: "waiting",     label: "Waiting" },
  { id: "done",        label: "Done" },
];

/** Status each editable type moves to when dropped in a column. */
export const COLUMN_STATUS: Partial<Record<WorkType, Partial<Record<WorkColumn, string>>>> = {
  ticket:  { todo: "open",     in_progress: "in_progress", waiting: "waiting", done: "resolved" },
  task:    { todo: "open",     in_progress: "in_progress", done: "done" }, // tasks have no waiting state
  project: { todo: "planning", in_progress: "active",      waiting: "on_hold", done: "completed" },
};

const TICKET_COL:  Record<string, WorkColumn> = { draft: "todo", open: "todo", in_progress: "in_progress", waiting: "waiting", resolved: "done", closed: "done" };
const TASK_COL:    Record<string, WorkColumn> = { open: "todo", in_progress: "in_progress", done: "done", cancelled: "done" };
const PROJECT_COL: Record<string, WorkColumn> = { planning: "todo", active: "in_progress", on_hold: "waiting", completed: "done", cancelled: "done" };
const INVOICE_COL: Record<string, WorkColumn> = { draft: "todo", sent: "waiting", viewed: "waiting", overdue: "waiting", paid: "done", cancelled: "done" };
const MEETING_COL: Record<string, WorkColumn> = { scheduled: "todo", rescheduled: "todo", completed: "done", cancelled: "done" };

const PRIORITY_RANK: Record<string, number> = { critical: 0, urgent: 0, high: 1, medium: 2, low: 3 };

export interface ClientIndex {
  byAny: Map<string, Client>;  // uuid, HBS ref, lower-cased email
}

export function indexClients(clients: Client[]): ClientIndex {
  const byAny = new Map<string, Client>();
  for (const c of clients) {
    if (c.id) byAny.set(c.id, c);
    if (c.clientId) byAny.set(c.clientId, c);
    if (c.email) byAny.set(c.email.trim().toLowerCase(), c);
  }
  return { byAny };
}

function findClient(idx: ClientIndex, ...keys: (string | undefined | null)[]): Client | undefined {
  for (const k of keys) {
    if (!k) continue;
    const hit = idx.byAny.get(k) ?? idx.byAny.get(k.trim().toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}

function shortKey(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase() || "0000"}`;
}

function isPast(date: string | undefined, now: number): boolean {
  if (!date) return false;
  const t = Date.parse(date.length === 10 ? `${date}T23:59:59` : date);
  return Number.isFinite(t) && t < now;
}

export interface BuildInput {
  clients: Client[];
  tickets?: Ticket[];
  tasks?: CRMTask[];
  projects?: Project[];
  meetings?: Meeting[];
  invoices?: Invoice[];
  now?: number;
  /** Done items older than this many days are dropped (keeps the board lean). */
  doneWindowDays?: number;
}

function invoiceTitle(inv: Invoice): string {
  const lines = Array.isArray(inv.lineItems) ? inv.lineItems.filter((l) => l?.description) : [];
  if (!lines.length) return `Invoice for ${inv.clientCompany || inv.clientName || "client"}`;
  return lines.length > 1 ? `${lines[0].description} +${lines.length - 1} more` : lines[0].description;
}

export function buildWorkItems(input: BuildInput): WorkItem[] {
  const now = input.now ?? Date.now();
  const idx = indexClients(input.clients);
  const projectsById = new Map((input.projects ?? []).map((p) => [p.id, p]));
  const items: WorkItem[] = [];
  const base = "/enter/backdrop/dashboard";

  for (const t of input.tickets ?? []) {
    const c = findClient(idx, t.clientId, t.requesterEmail);
    const column = TICKET_COL[t.status] ?? "todo";
    items.push({
      id: t.id, key: t.ticketNumber || shortKey("TKT", t.id), type: "ticket",
      title: t.title, column, status: t.status, priority: t.priority,
      assignee: t.assignedTo || undefined,
      clientId: c?.id, clientName: c?.company || c?.name || (t.isInternal ? undefined : t.requesterName),
      dueDate: t.dueDate, overdue: column !== "done" && isPast(t.dueDate, now),
      internal: !!t.isInternal,
      updatedAt: t.updatedAt || t.createdAt, href: `${base}/tickets/${t.id}`,
    });
  }

  for (const t of input.tasks ?? []) {
    const p = t.projectId ? projectsById.get(t.projectId) : undefined;
    const c = findClient(idx, t.clientId, p?.clientId, p?.clientEmail);
    const column = TASK_COL[t.status] ?? "todo";
    items.push({
      id: t.id, key: shortKey("TASK", t.id), type: "task",
      title: t.title, column, status: t.status, priority: t.priority,
      assignee: t.assignedTo || undefined,
      clientId: c?.id, clientName: c?.company || c?.name,
      projectId: p?.id, projectName: p?.name,
      dueDate: t.dueDate, overdue: column !== "done" && isPast(t.dueDate, now),
      updatedAt: t.completedAt || t.createdAt,
      href: p ? `${base}/projects/${p.id}` : `${base}/tasks`,
    });
  }

  for (const p of input.projects ?? []) {
    const c = findClient(idx, p.clientId, p.clientEmail);
    const column = PROJECT_COL[p.status] ?? "todo";
    items.push({
      id: p.id, key: shortKey("PRJ", p.id), type: "project",
      title: p.name, column, status: p.status,
      clientId: c?.id, clientName: c?.company || c?.name || p.clientName,
      projectId: p.id, projectName: p.name,
      dueDate: p.endDate, overdue: column !== "done" && isPast(p.endDate, now),
      updatedAt: p.updatedAt || p.createdAt, href: `${base}/projects/${p.id}`,
    });
  }

  for (const m of input.meetings ?? []) {
    const p = m.projectId ? projectsById.get(m.projectId) : undefined;
    const c = findClient(idx, m.clientId, m.clientEmail, p?.clientId);
    let column = MEETING_COL[m.status] ?? "todo";
    if (column === "todo" && isPast(m.endTime, now)) column = "waiting"; // happened, notes/outcome pending
    items.push({
      id: m.id, key: shortKey("MTG", m.id), type: "meeting",
      title: m.title, column, status: m.status,
      assignee: m.hostUsername || undefined,
      clientId: c?.id, clientName: c?.company || c?.name || m.clientName,
      projectId: p?.id, projectName: p?.name,
      dueDate: m.startTime,
      updatedAt: m.updatedAt || m.createdAt, href: `${base}/meetings`,
    });
  }

  for (const inv of input.invoices ?? []) {
    const c = findClient(idx, inv.clientEmail);
    const column = INVOICE_COL[inv.status] ?? "todo";
    const overdue = inv.status === "overdue" || (column === "waiting" && isPast(inv.dueDate, now));
    items.push({
      id: inv.id, key: inv.invoiceNumber || shortKey("INV", inv.id), type: "invoice",
      title: invoiceTitle(inv),
      column, status: overdue && inv.status !== "overdue" ? "overdue" : inv.status,
      assignee: inv.createdBy || undefined,
      clientId: c?.id, clientName: c?.company || c?.name || inv.clientCompany || inv.clientName,
      dueDate: inv.dueDate, overdue,
      amount: inv.total, currency: inv.currency,
      updatedAt: inv.lastUpdatedAt || inv.paidDate || inv.createdAt, href: `${base}/invoices/${inv.id}`,
    });
  }

  const windowMs = (input.doneWindowDays ?? 30) * 86_400_000;
  return items
    .filter((i) => i.column !== "done" || now - Date.parse(i.updatedAt || "") <= windowMs || !i.updatedAt)
    .sort((a, b) =>
      Number(!!b.overdue) - Number(!!a.overdue) ||
      (PRIORITY_RANK[a.priority ?? ""] ?? 4) - (PRIORITY_RANK[b.priority ?? ""] ?? 4) ||
      (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}
