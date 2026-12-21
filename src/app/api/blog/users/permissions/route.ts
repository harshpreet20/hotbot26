/**
 * Module-level permission overrides per user.
 *
 * GET  /api/blog/users/permissions?userId=X  – get overrides (admin+)
 * PUT  /api/blog/users/permissions           – set overrides (admin+)
 * GET  /api/blog/users/permissions/me        – caller's own effective perms
 */
import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/dashboardAuth";
import { readWhere, insert, updateById } from "@/lib/store";
import { resolvePermissions, invalidatePermissionCache } from "@/lib/agents/accessControl";
import { ROLE_DEFAULT_PERMISSIONS, canManageRole } from "@/lib/permissions";
import { sb, isSupabaseEnabled } from "@/lib/supabase";
import { logAction } from "@/lib/agents/monitoring";
import type { Permission, Role, UserModulePermissions } from "@/types/dashboard";

async function getTargetRole(userId: string): Promise<Role | null> {
  if (!isSupabaseEnabled()) return null;
  const { data } = await sb().from("backdrop_users").select("role").eq("id", userId).maybeSingle();
  return (data?.role as Role) ?? null;
}

const ALL_PERMISSIONS: Permission[] = [
  "blog:read", "blog:write", "blog:publish", "blog:admin",
  "crm:read", "crm:write", "crm:publish", "crm:admin",
  "invoice:read", "invoice:write", "invoice:publish", "invoice:admin",
  "tickets:read", "tickets:write", "tickets:publish", "tickets:admin",
  "users:read", "users:write", "users:publish", "users:admin",
  "monitoring:read", "monitoring:write", "monitoring:publish", "monitoring:admin",
  "team_chat:read", "team_chat:write", "team_chat:publish", "team_chat:admin",
];

function getToken(req: NextRequest): string | null {
  return (
    req.cookies.get("backdrop_auth")?.value ||
    req.headers.get("authorization")?.replace("Bearer ", "") ||
    null
  );
}

// GET /api/blog/users/permissions?userId=X  → return overrides + effective set
export async function GET(req: NextRequest) {
  const token = getToken(req);
  const { searchParams } = new URL(req.url);
  const targetUserId = searchParams.get("userId");

  // "me" query: return own effective permissions (any authenticated user)
  if (searchParams.get("me") === "1" || !targetUserId) {
    const result = await resolvePermissions(token);
    if (!result) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({
      userId:      result.session.userId,
      role:        result.session.role,
      permissions: Array.from(result.permissions),
      defaults:    ROLE_DEFAULT_PERMISSIONS[result.session.role] ?? [],
    });
  }

  // Admin: get another user's overrides
  const session = await authorizeAdmin(token);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const rows = await readWhere<UserModulePermissions>("user_permissions", "user_id", targetUserId);
  return NextResponse.json({ overrides: rows[0] ?? null });
}

// PUT /api/blog/users/permissions  → set grants/revokes for a user (admin+)
export async function PUT(req: NextRequest) {
  const token = getToken(req);
  const session = await authorizeAdmin(token);
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let body: { userId?: string; grants?: string[]; revokes?: string[] };
  try { body = await req.json() as typeof body; }
  catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }

  const { userId, grants = [], revokes = [] } = body;
  if (!userId) return NextResponse.json({ error: "userId required." }, { status: 400 });

  // Validate permission strings
  const invalid = [...grants, ...revokes].filter((p) => !ALL_PERMISSIONS.includes(p as Permission));
  if (invalid.length) {
    return NextResponse.json({ error: `Invalid permissions: ${invalid.join(", ")}` }, { status: 400 });
  }

  // Hierarchy: only super_admin may change anyone's overrides freely. An admin
  // may not edit their own overrides, may only touch users whose role they can
  // manage, and may only grant permissions they hold themselves.
  if (session.role !== "super_admin") {
    if (userId === session.userId) {
      return NextResponse.json({ error: "You cannot change your own permissions." }, { status: 403 });
    }
    const targetRole = await getTargetRole(userId);
    if (!targetRole || !canManageRole(session.role, targetRole)) {
      return NextResponse.json({ error: "You cannot change permissions for this user." }, { status: 403 });
    }
    const own = new Set(ROLE_DEFAULT_PERMISSIONS[session.role] ?? []);
    const beyond = grants.filter((g) => !own.has(g as Permission));
    if (beyond.length) {
      return NextResponse.json({ error: `You cannot grant: ${beyond.join(", ")}` }, { status: 403 });
    }
  }

  const rows = await readWhere<UserModulePermissions>("user_permissions", "user_id", userId);
  const now = new Date().toISOString();

  if (rows[0]) {
    await updateById<UserModulePermissions>("user_permissions", rows[0].id, {
      grants:    grants as Permission[],
      revokes:   revokes as Permission[],
      updatedAt: now,
      updatedBy: session.username,
    });
  } else {
    await insert<UserModulePermissions>("user_permissions", {
      id:        `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      grants:    grants as Permission[],
      revokes:   revokes as Permission[],
      updatedAt: now,
      updatedBy: session.username,
    });
  }

  invalidatePermissionCache(userId);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await logAction({
    session,
    action:       "user.permissions_updated",
    resourceType: "user",
    resourceId:   userId,
    details:      { grants, revokes },
    ip,
  });

  return NextResponse.json({ success: true });
}
