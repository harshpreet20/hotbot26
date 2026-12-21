import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/dashboardAuth";
import { sessionPermissions } from "@/lib/agents/accessControl";
import type { Permission, Role, SessionInfo } from "@/types/dashboard";

/**
 * Authenticate a backdrop request and check it against the role/permission
 * model managed in the Users panel.
 *
 * Allowed when the user holds at least one of `perms` (role defaults merged
 * with their per-user grants and revokes) AND either:
 *   - no `roles` baseline is given, or their role is in `roles`, or
 *   - one of `perms` was explicitly granted to them in the Users panel.
 *
 * So revoking a permission always removes access, granting one always adds
 * it, and role defaults keep today's behaviour.
 *
 *   const auth = await requirePermission(req, ["crm:read"], CRM_ROLES);
 *   if (auth instanceof NextResponse) return auth;
 */
export async function requirePermission(
  req: NextRequest,
  perms: Permission[],
  roles?: Role[],
): Promise<SessionInfo | NextResponse> {
  const session = await requireAuth(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await sessionAllowed(session, perms, roles))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return session;
}

export async function sessionAllowed(
  session: SessionInfo,
  perms: Permission[],
  roles?: Role[],
): Promise<boolean> {
  const { permissions, grants } = await sessionPermissions(session);
  if (!perms.some((p) => permissions.includes(p))) return false;
  if (!roles || roles.includes(session.role)) return true;
  return perms.some((p) => grants.includes(p));
}

/** Roles that work client accounts day to day (matches the sidebar). */
export const CLIENT_WORK_ROLES: Role[] = ["super_admin", "admin", "manager", "sales", "crm_operator"];
/** Roles that see the task/ticket queues (matches the sidebar). */
export const QUEUE_ROLES: Role[] = ["super_admin", "admin", "manager", "sales", "crm_operator", "agent"];
