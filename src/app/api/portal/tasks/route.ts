import { NextRequest, NextResponse } from "next/server";
import { getPortalUser, belongsToPortalUser } from "@/lib/portalAuth";
import { readAll } from "@/lib/store";

interface RawTask {
  id: string;
  title: string;
  description?: string;
  priority: string;
  status: string;
  dueDate?: string;
  createdAt?: string;
  clientId?: string;
  projectId?: string;
  linkedEntityType?: string;
  linkedEntityLabel?: string;
}

// GET — list tasks linked to the authenticated portal user's client
export async function GET(req: NextRequest): Promise<NextResponse> {
  const user = await getPortalUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allTasks = await readAll<RawTask>("crm_tasks");
  const projectId = new URL(req.url).searchParams.get("projectId");

  // A task is the client's when it is tagged with their client id, or when it
  // belongs to one of their projects.
  const projects = await readAll<{ id: string; clientId?: string; clientEmail?: string }>("projects");
  const ownProjectIds = new Set(projects.filter((p) => belongsToPortalUser(user, p)).map((p) => p.id));

  const tasks = allTasks
    .filter((t) => belongsToPortalUser(user, { clientId: t.clientId }) || (!!t.projectId && ownProjectIds.has(t.projectId)))
    .filter((t) => !projectId || t.projectId === projectId)
    .map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      createdAt: t.createdAt,
      projectId: t.projectId,
      linkedEntityType: t.linkedEntityType,
      linkedEntityLabel: t.linkedEntityLabel,
    }));

  return NextResponse.json({ tasks });
}
