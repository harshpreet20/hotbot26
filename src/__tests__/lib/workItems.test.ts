import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildWorkItems } from "@/lib/work/items";
import type { Client, CRMTask, Invoice, Meeting, Project, Ticket } from "@/types/dashboard";

const NOW = Date.parse("2026-12-20T10:00:00Z");
const client = { id: "c-uuid", clientId: "HBS-ABC12", name: "Riya Kapoor", email: "riya@kapoorfoods.in", company: "Kapoor Foods" } as Client;
const other  = { id: "c-2", clientId: "HBS-ZZZ99", name: "Other", email: "o@x.in", company: "Other Co" } as Client;

describe("buildWorkItems", () => {
  it("puts every source on one board and links each to its client", () => {
    const items = buildWorkItems({
      now: NOW,
      clients: [client, other],
      tickets:  [{ id: "t1", ticketNumber: "TKT-0042", title: "Checkout broken", status: "open", priority: "critical", requesterEmail: "RIYA@kapoorfoods.in", requesterName: "Riya", updatedAt: "2026-12-19T00:00:00Z", createdAt: "2026-12-18T00:00:00Z" } as Ticket],
      projects: [{ id: "p1", name: "Website rebuild", clientId: "HBS-ABC12", status: "active", updatedAt: "2026-12-10T00:00:00Z", createdAt: "2026-11-01T00:00:00Z" } as Project],
      tasks:    [{ id: "k1", title: "Fix cart", status: "in_progress", priority: "high", projectId: "p1", assignedTo: "anika", createdAt: "2026-12-18T00:00:00Z" } as CRMTask],
      meetings: [{ id: "m1", title: "Kickoff", status: "scheduled", clientEmail: "riya@kapoorfoods.in", hostUsername: "dev", startTime: "2026-12-22T10:00:00Z", endTime: "2026-12-22T11:00:00Z", createdAt: "x", updatedAt: "2026-12-15T00:00:00Z" } as Meeting],
      invoices: [{ id: "i1", invoiceNumber: "INV-0007", status: "sent", clientEmail: "riya@kapoorfoods.in", clientName: "Riya", total: 48250, currency: "INR", dueDate: "2026-12-01", createdAt: "2026-11-20T00:00:00Z", createdBy: "fin" } as Invoice],
    });
    expect(items.map((i) => i.type).sort()).toEqual(["invoice", "meeting", "project", "task", "ticket"]);
    expect(items.every((i) => i.clientId === "c-uuid")).toBe(true);
    const task = items.find((i) => i.type === "task")!;
    expect(task).toMatchObject({ column: "in_progress", projectName: "Website rebuild", href: "/enter/backdrop/dashboard/projects/p1" });
    const inv = items.find((i) => i.type === "invoice")!;
    expect(inv).toMatchObject({ key: "INV-0007", column: "waiting", overdue: true, status: "overdue", amount: 48250 });
    // Overdue items sort first.
    expect(items[0].overdue).toBe(true);
  });

  it("maps statuses to columns and drops old finished work", () => {
    const items = buildWorkItems({
      now: NOW, clients: [], doneWindowDays: 30,
      tickets: [
        { id: "a", ticketNumber: "TKT-1", title: "a", status: "waiting",  updatedAt: "2026-12-19T00:00:00Z" } as Ticket,
        { id: "b", ticketNumber: "TKT-2", title: "b", status: "resolved", updatedAt: "2026-12-18T00:00:00Z" } as Ticket,
        { id: "c", ticketNumber: "TKT-3", title: "c", status: "closed",   updatedAt: "2026-09-01T00:00:00Z" } as Ticket,
      ],
    });
    expect(items.map((i) => [i.key, i.column])).toEqual([["TKT-1", "waiting"], ["TKT-2", "done"]]);
  });

  it("does not attach work to a client it does not belong to", () => {
    const items = buildWorkItems({
      now: NOW, clients: [client],
      tickets: [{ id: "x", ticketNumber: "TKT-9", title: "x", status: "open", requesterEmail: "stranger@else.com", requesterName: "Stranger", updatedAt: "2026-12-19T00:00:00Z" } as Ticket],
    });
    expect(items[0].clientId).toBeUndefined();
  });
});

vi.mock("@/lib/agents/accessControl", () => ({ sessionPermissions: vi.fn() }));
import { sessionPermissions } from "@/lib/agents/accessControl";
import { sessionAllowed } from "@/lib/requirePermission";
import type { SessionInfo } from "@/types/dashboard";

describe("sessionAllowed (Users-panel permissions)", () => {
  const sp = vi.mocked(sessionPermissions);
  const sales   = { role: "sales",   userId: "u1", username: "s" } as SessionInfo;
  const finance = { role: "finance", userId: "u2", username: "f" } as SessionInfo;
  beforeEach(() => sp.mockReset());

  it("keeps role defaults", async () => {
    sp.mockResolvedValue({ permissions: ["crm:read", "crm:write"], grants: [] });
    expect(await sessionAllowed(sales, ["crm:read"], ["sales"])).toBe(true);
  });

  it("a revoke removes access even for an allowed role", async () => {
    sp.mockResolvedValue({ permissions: ["tickets:read"], grants: [] });
    expect(await sessionAllowed(sales, ["crm:read"], ["sales"])).toBe(false);
  });

  it("a role outside the baseline needs an explicit grant", async () => {
    sp.mockResolvedValue({ permissions: ["crm:read", "invoice:read"], grants: [] });
    expect(await sessionAllowed(finance, ["crm:read"], ["sales"])).toBe(false);
    sp.mockResolvedValue({ permissions: ["crm:read", "invoice:read"], grants: ["crm:read"] });
    expect(await sessionAllowed(finance, ["crm:read"], ["sales"])).toBe(true);
  });
});
