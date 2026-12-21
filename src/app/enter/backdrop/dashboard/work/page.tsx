"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, CalendarClock, CheckSquare, FolderKanban, LayoutGrid, LifeBuoy,
  List, RefreshCw, Receipt, Search, UserRound,
} from "lucide-react";
import { DashboardShell } from "@/components/backdrop/DashboardShell";
import { COLUMN_STATUS, WORK_COLUMNS, type WorkColumn, type WorkItem, type WorkType } from "@/lib/work/items";

// ── Visual language ───────────────────────────────────────────────────────────

const TYPE_META: Record<WorkType, { label: string; color: string; Icon: typeof LifeBuoy }> = {
  ticket:  { label: "Ticket",  color: "#60a5fa", Icon: LifeBuoy },
  task:    { label: "Task",    color: "#34d399", Icon: CheckSquare },
  project: { label: "Project", color: "#a78bfa", Icon: FolderKanban },
  meeting: { label: "Meeting", color: "#fbbf24", Icon: CalendarClock },
  invoice: { label: "Invoice", color: "#f472b6", Icon: Receipt },
};

const PRIORITY_COLOR: Record<string, string> = {
  critical: "#f87171", urgent: "#f87171", high: "#fbbf24", medium: "#60a5fa", low: "#8a96aa",
};

const COLUMN_ACCENT: Record<WorkColumn, string> = {
  todo: "#8a96aa", in_progress: "#60a5fa", waiting: "#fbbf24", done: "#34d399",
};

const panel = { background: "#0f1626", border: "1px solid rgba(255,255,255,0.08)" } as const;
const control = "rounded-lg px-3 py-2 text-sm text-white outline-none bg-white/[0.04] border border-white/10";

interface Feed {
  items: WorkItem[];
  clients: { id: string; name: string; ref?: string }[];
  assignees: string[];
  can: { tickets: boolean; tasks: boolean; projects: boolean; meetings: boolean; invoices: boolean; moveProjects: boolean };
  me: string;
}

function formatDate(d?: string) {
  if (!d) return "";
  const t = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function formatMoney(n: number, currency = "INR") {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(n); }
  catch { return `${currency} ${Math.round(n).toLocaleString("en-IN")}`; }
}

function initials(name?: string) {
  if (!name) return "";
  return name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function WorkBoardPage() {
  const router = useRouter();
  const [feed, setFeed]       = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState("");
  const [notice, setNotice]   = useState("");

  const [clientId, setClientId] = useState("");
  const [types, setTypes]       = useState<Set<WorkType>>(new Set());
  const [assignee, setAssignee] = useState("");
  const [mine, setMine]         = useState(false);
  const [query, setQuery]       = useState("");
  const [view, setView]         = useState<"board" | "list">("board");
  const [dragId, setDragId]     = useState<string | null>(null);
  const [dropCol, setDropCol]   = useState<WorkColumn | null>(null);

  // Read ?client= / ?type= / ?view= once on mount (deep links from Clients page).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setClientId(p.get("client") ?? "");
    const t = (p.get("type") ?? "").split(",").filter((x): x is WorkType => x in TYPE_META);
    if (t.length) setTypes(new Set(t));
    if (p.get("view") === "list") setView("list");
    try { if (!p.get("view") && localStorage.getItem("work_view") === "list") setView("list"); } catch {}
  }, []);

  // Keep the URL shareable.
  useEffect(() => {
    const p = new URLSearchParams();
    if (clientId) p.set("client", clientId);
    if (types.size) p.set("type", Array.from(types).join(","));
    if (view === "list") p.set("view", "list");
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    try { localStorage.setItem("work_view", view); } catch {}
  }, [clientId, types, view]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const r = await fetch("/api/dashboard/work", { credentials: "same-origin" });
      if (r.status === 401) { router.replace("/enter/backdrop"); return; }
      if (r.status === 403) { setError("Your role does not include tickets, tasks, projects or invoices. Ask an admin to grant access in Users."); return; }
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as Feed;
      if (!Array.isArray(d?.items)) throw new Error("bad payload");
      setFeed(d);
    } catch {
      setError("Couldn't load the board. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    if (!feed) return [];
    const q = query.trim().toLowerCase();
    return feed.items.filter((i) =>
      (!clientId || i.clientId === clientId) &&
      (!types.size || types.has(i.type)) &&
      (!assignee || i.assignee === assignee) &&
      (!mine || i.assignee === feed.me) &&
      (!q || [i.key, i.title, i.clientName, i.projectName, i.assignee].some((v) => v?.toLowerCase().includes(q))));
  }, [feed, clientId, types, assignee, mine, query]);

  const byColumn = useMemo(() => {
    const m: Record<WorkColumn, WorkItem[]> = { todo: [], in_progress: [], waiting: [], done: [] };
    for (const i of filtered) m[i.column].push(i);
    return m;
  }, [filtered]);

  const summary = useMemo(() => {
    const open = filtered.filter((i) => i.column !== "done");
    const unpaid = filtered.filter((i) => i.type === "invoice" && i.column === "waiting");
    return {
      tickets:  open.filter((i) => i.type === "ticket").length,
      tasks:    open.filter((i) => i.type === "task").length,
      projects: open.filter((i) => i.type === "project").length,
      overdue:  open.filter((i) => i.overdue).length,
      unpaid:   unpaid.reduce((s, i) => s + (i.amount ?? 0), 0),
      currency: unpaid[0]?.currency ?? "INR",
    };
  }, [filtered]);

  function canMove(i: WorkItem) {
    if (!feed) return false;
    if (i.type === "ticket")  return feed.can.tickets;
    if (i.type === "task")    return feed.can.tasks;
    if (i.type === "project") return feed.can.moveProjects;
    return false;
  }

  async function move(item: WorkItem, to: WorkColumn) {
    if (item.column === to || !canMove(item)) return;
    const status = COLUMN_STATUS[item.type]?.[to];
    if (!status) { setNotice(`${TYPE_META[item.type].label}s can't be moved to ${WORK_COLUMNS.find((c) => c.id === to)?.label}.`); return; }
    const endpoint = item.type === "ticket" ? "tickets" : item.type === "task" ? "tasks" : "projects";
    const prev = feed;
    setFeed((f) => f && { ...f, items: f.items.map((x) => (x.id === item.id && x.type === item.type ? { ...x, column: to, status, overdue: to === "done" ? false : x.overdue } : x)) });
    try {
      const r = await fetch(`/api/dashboard/${endpoint}`, {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status }),
      });
      if (!r.ok) throw new Error(r.status === 403 ? "You don't have permission to change this." : "Update failed.");
      setNotice(`${item.key} moved to ${WORK_COLUMNS.find((c) => c.id === to)?.label}.`);
    } catch (e) {
      setFeed(prev);
      setNotice(e instanceof Error ? e.message : "Update failed.");
    }
  }

  function toggleType(t: WorkType) {
    setTypes((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  }

  const availableTypes = (Object.keys(TYPE_META) as WorkType[]).filter((t) => {
    if (!feed) return true;
    const c = feed.can;
    return t === "ticket" ? c.tickets : t === "task" ? c.tasks : t === "invoice" ? c.invoices : t === "meeting" ? c.meetings : c.projects;
  });

  const selectedClient = feed?.clients.find((c) => c.id === clientId);

  return (
    <DashboardShell>
      <div className="px-4 sm:px-6 py-6 space-y-5 max-w-[1600px] mx-auto">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <h1 className="text-white text-xl font-semibold tracking-tight">
              {selectedClient ? selectedClient.name : "Work Board"}
            </h1>
            <p className="text-slate-500 text-sm mt-1">
              {selectedClient
                ? <>Everything for {selectedClient.ref ? <span className="font-mono">{selectedClient.ref}</span> : "this client"}, from first ticket to final invoice.</>
                : "Tickets, tasks, projects, meetings and invoices in one place."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="View" className="flex rounded-lg p-0.5 bg-white/[0.04] border border-white/10">
              {([["board", LayoutGrid, "Board"], ["list", List, "List"]] as const).map(([v, Icon, label]) => (
                <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${view === v ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`}>
                  <Icon size={14} strokeWidth={2} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void load()} aria-label="Refresh board"
              className="p-2 rounded-lg text-slate-400 hover:text-white bg-white/[0.04] border border-white/10 active:scale-[0.97] transition">
              <RefreshCw size={15} strokeWidth={2} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
          <label className="relative block">
            <span className="sr-only">Search work items</span>
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search key, title, client…"
              className={`${control} w-full pl-9`} />
          </label>
          <label className="block">
            <span className="sr-only">Client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)} className={`${control} w-full`}>
              <option value="">All clients</option>
              {feed?.clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.ref ? ` (${c.ref})` : ""}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Assignee</span>
            <select value={assignee} onChange={(e) => { setAssignee(e.target.value); if (e.target.value) setMine(false); }} className={`${control} w-full`}>
              <option value="">Any assignee</option>
              {feed?.assignees.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <button type="button" aria-pressed={mine} onClick={() => { setMine((m) => !m); setAssignee(""); }}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm border transition ${mine ? "bg-blue-500/15 border-blue-400/40 text-blue-200" : "bg-white/[0.04] border-white/10 text-slate-300 hover:text-white"}`}>
            <UserRound size={14} aria-hidden="true" /> Assigned to me
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by type">
          {availableTypes.map((t) => {
            const { label, color, Icon } = TYPE_META[t];
            const on = types.has(t);
            return (
              <button key={t} type="button" aria-pressed={on} onClick={() => toggleType(t)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition"
                style={on ? { background: `${color}22`, borderColor: `${color}66`, color } : { borderColor: "rgba(255,255,255,0.1)", color: "#a5b0c2" }}>
                <Icon size={12} aria-hidden="true" /> {label}s
              </button>
            );
          })}
          {(types.size > 0 || clientId || assignee || mine || query) && (
            <button type="button" onClick={() => { setTypes(new Set()); setClientId(""); setAssignee(""); setMine(false); setQuery(""); }}
              className="text-xs text-slate-400 hover:text-white underline underline-offset-2 ml-1">Clear filters</button>
          )}
        </div>

        {/* Summary strip */}
        {feed && !error && (
          <dl className="grid grid-cols-2 md:grid-cols-5 divide-x divide-white/5 rounded-xl overflow-hidden" style={panel}>
            {[
              ["Open tickets", String(summary.tickets)],
              ["Open tasks", String(summary.tasks)],
              ["Active projects", String(summary.projects)],
              ["Overdue", String(summary.overdue)],
              ["Awaiting payment", feed.can.invoices ? formatMoney(summary.unpaid, summary.currency) : "—"],
            ].map(([k, v], idx) => (
              <div key={k} className={`px-4 py-3 ${idx > 1 ? "border-t md:border-t-0 border-white/5" : ""}`}>
                <dt className="text-[11px] uppercase tracking-wider text-slate-500">{k}</dt>
                <dd className={`mt-1 font-mono text-lg ${k === "Overdue" && summary.overdue ? "text-red-300" : "text-white"}`}>{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <p role="status" aria-live="polite" className="sr-only">{notice}</p>
        {notice && (
          <div className="text-xs text-slate-300 flex items-center justify-between rounded-lg px-3 py-2" style={panel}>
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")} className="text-slate-500 hover:text-white">Dismiss</button>
          </div>
        )}

        {error ? (
          <div role="alert" className="rounded-xl p-6 text-sm flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
            style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.25)" }}>
            <span className="flex items-center gap-2 text-red-200"><AlertTriangle size={16} aria-hidden="true" /> {error}</span>
            <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-lg text-xs text-white bg-white/10 hover:bg-white/15">Try again</button>
          </div>
        ) : loading && !feed ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4" aria-busy="true" aria-label="Loading board">
            {WORK_COLUMNS.map((c) => (
              <div key={c.id} className="rounded-xl p-3 space-y-2" style={panel}>
                <div className="h-4 w-24 rounded bg-white/5 animate-pulse" />
                {[0, 1, 2].map((n) => <div key={n} className="h-20 rounded-lg bg-white/[0.03] animate-pulse" />)}
              </div>
            ))}
          </div>
        ) : view === "board" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {WORK_COLUMNS.map((col) => (
              <section key={col.id} aria-labelledby={`col-${col.id}`}
                onDragOver={(e) => { if (dragId) { e.preventDefault(); setDropCol(col.id); } }}
                onDragLeave={() => setDropCol((c) => (c === col.id ? null : c))}
                onDrop={(e) => {
                  e.preventDefault(); setDropCol(null);
                  const item = feed?.items.find((i) => `${i.type}:${i.id}` === dragId);
                  setDragId(null);
                  if (item) void move(item, col.id);
                }}
                className="rounded-xl p-3 transition-colors"
                style={{ ...panel, ...(dropCol === col.id ? { borderColor: `${COLUMN_ACCENT[col.id]}88`, background: "#121b2e" } : {}) }}>
                <header className="flex items-center justify-between px-1 pb-3">
                  <h2 id={`col-${col.id}`} className="text-xs font-semibold uppercase tracking-wider flex items-center gap-2" style={{ color: COLUMN_ACCENT[col.id] }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: COLUMN_ACCENT[col.id] }} aria-hidden="true" />
                    {col.label}
                  </h2>
                  <span className="text-xs font-mono text-slate-500">{byColumn[col.id].length}</span>
                </header>
                <ul className="space-y-2 max-h-[70vh] overflow-y-auto pr-0.5" tabIndex={0} aria-label={`${col.label} items`}>
                  {byColumn[col.id].length === 0 && (
                    <li className="text-xs text-slate-500 text-center py-8 rounded-lg border border-dashed border-white/10">
                      {col.id === "done" ? "Nothing finished in the last 30 days" : "Nothing here"}
                    </li>
                  )}
                  {byColumn[col.id].map((item) => (
                    <WorkCard key={`${item.type}:${item.id}`} item={item} movable={canMove(item)}
                      onDragStart={() => setDragId(`${item.type}:${item.id}`)} onDragEnd={() => { setDragId(null); setDropCol(null); }}
                      onMove={(to) => void move(item, to)} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="rounded-xl overflow-x-auto" style={panel} tabIndex={0} role="region" aria-label="Work items table">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-white/5">
                  <th scope="col" className="px-4 py-3 font-medium">Key</th>
                  <th scope="col" className="px-4 py-3 font-medium">Title</th>
                  <th scope="col" className="px-4 py-3 font-medium">Client</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Assignee</th>
                  <th scope="col" className="px-4 py-3 font-medium">Due</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">No work items match these filters.</td></tr>
                )}
                {filtered.map((i) => {
                  const { color, Icon, label } = TYPE_META[i.type];
                  return (
                    <tr key={`${i.type}:${i.id}`} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs" style={{ color }}>
                          <Icon size={13} aria-label={label} /> {i.key}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={i.href} className="text-white hover:underline">{i.title}</Link>
                        {i.projectName && i.type !== "project" && <div className="text-xs text-slate-500">{i.projectName}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{i.clientName ?? <span className="text-slate-500">{i.internal ? "Internal" : "—"}</span>}</td>
                      <td className="px-4 py-2.5">
                        <span className="text-xs px-2 py-0.5 rounded-full capitalize" style={{ background: `${COLUMN_ACCENT[i.column]}1f`, color: COLUMN_ACCENT[i.column] }}>
                          {i.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{i.assignee ?? <span className="text-slate-500">Unassigned</span>}</td>
                      <td className={`px-4 py-2.5 whitespace-nowrap ${i.overdue ? "text-red-300" : "text-slate-400"}`}>{formatDate(i.dueDate)}{i.overdue ? " · overdue" : ""}</td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-300">{i.amount != null ? formatMoney(i.amount, i.currency) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

// ── Card ──────────────────────────────────────────────────────────────────────

function WorkCard({ item, movable, onDragStart, onDragEnd, onMove }: {
  item: WorkItem; movable: boolean;
  onDragStart: () => void; onDragEnd: () => void; onMove: (to: WorkColumn) => void;
}) {
  const { color, Icon, label } = TYPE_META[item.type];
  return (
    <li draggable={movable} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }} onDragEnd={onDragEnd}
      className={`group rounded-lg p-3 border transition-colors ${movable ? "cursor-grab active:cursor-grabbing" : ""}`}
      style={{ background: "rgba(255,255,255,0.025)", borderColor: item.overdue ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.07)" }}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono" style={{ color }}>
          <Icon size={12} strokeWidth={2} aria-label={label} /> {item.key}
        </span>
        {item.priority && (
          <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: PRIORITY_COLOR[item.priority] ?? "#8a96aa" }}>
            {item.priority}
          </span>
        )}
      </div>
      <Link href={item.href} className="block mt-1.5 text-sm text-white leading-snug hover:underline line-clamp-2">{item.title}</Link>
      {(item.clientName || item.projectName) && (
        <p className="mt-1 text-xs text-slate-500 truncate">
          {item.clientName}{item.clientName && item.projectName && item.type !== "project" ? " · " : ""}{item.type !== "project" ? item.projectName : ""}
        </p>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {item.assignee ? (
            <span title={item.assignee} className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-[10px] font-semibold text-white bg-white/10">
              {initials(item.assignee)}<span className="sr-only"> assigned to {item.assignee}</span>
            </span>
          ) : <span className="text-slate-500">Unassigned</span>}
          {item.dueDate && (
            <span className={item.overdue ? "text-red-300" : "text-slate-400"}>
              {item.overdue ? "Overdue " : ""}{formatDate(item.dueDate)}
            </span>
          )}
        </div>
        {item.amount != null && <span className="font-mono text-slate-300">{formatMoney(item.amount, item.currency)}</span>}
      </div>
      {movable && (
        <label className="mt-2 block">
          <span className="sr-only">Move {item.key} to</span>
          <select value={item.column} onChange={(e) => onMove(e.target.value as WorkColumn)}
            className="w-full rounded-md px-2 py-1 text-xs text-slate-300 bg-white/[0.03] border border-white/10 outline-none opacity-80 group-hover:opacity-100 focus:opacity-100">
            {WORK_COLUMNS.filter((c) => c.id === item.column || COLUMN_STATUS[item.type]?.[c.id]).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      )}
    </li>
  );
}
