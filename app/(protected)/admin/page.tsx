import { UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function updateUserAccessAction(formData: FormData) {
  "use server";

  const admin = await requireAdmin();
  const targetUserId = String(formData.get("targetUserId") ?? "").trim();
  if (!targetUserId) {
    return;
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true },
  });
  if (!targetUser) {
    return;
  }

  const roleRaw = String(formData.get("role") ?? "USER").trim().toUpperCase();
  const nextRole = roleRaw === "ADMIN" ? UserRole.ADMIN : UserRole.USER;
  let loginEnabled = formData.get("loginEnabled") === "on";
  let canManageUsers = formData.get("canManageUsers") === "on";
  const canViewAgentRunLogs = formData.get("canViewAgentRunLogs") === "on";

  if (targetUserId === admin.id) {
    loginEnabled = true;
    canManageUsers = true;
  }

  await prisma.user.update({
    where: { id: targetUserId },
    data: {
      role: targetUserId === admin.id ? UserRole.ADMIN : nextRole,
      loginEnabled,
      canManageUsers,
      canViewAgentRunLogs,
    },
  });

  revalidatePath("/admin");
}

export default async function AdminPage() {
  const admin = await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      loginEnabled: true,
      canManageUsers: true,
      canViewAgentRunLogs: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const recentAgentRuns = admin.canViewAgentRunLogs
    ? await prisma.agentRunLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          agentName: true,
          status: true,
          createdAt: true,
          user: {
            select: {
              email: true,
            },
          },
          error: true,
        },
      })
    : [];

  return (
    <main className="space-y-4">
      <Card title="Admin" subtitle="Control sign-in access and permissions for email/password accounts.">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="panel-soft p-3 text-sm leading-6 text-soft">
            <p className="section-kicker">Login enabled</p>
            <p className="mt-1">The account can sign in with email and password.</p>
          </div>
          <div className="panel-soft p-3 text-sm leading-6 text-soft">
            <p className="section-kicker">Role</p>
            <p className="mt-1">Admin is the elevated account type.</p>
          </div>
          <div className="panel-soft p-3 text-sm leading-6 text-soft">
            <p className="section-kicker">Manage users</p>
            <p className="mt-1">Allows access to this page and user-permission updates.</p>
          </div>
        </div>
      </Card>

      <Card title="User access control">
        <div className="space-y-3">
          {users.map((user) => {
            const isSelf = user.id === admin.id;
            return (
              <form key={user.id} action={updateUserAccessAction} className="surface-row p-4">
                <input type="hidden" name="targetUserId" value={user.id} />
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-main">{user.email}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      {user.name ? `${user.name} | ` : ""}Created {formatDate(user.createdAt)} | Last update{" "}
                      {formatDate(user.updatedAt)}
                    </p>
                  </div>
                  <button type="submit" className="btn-primary px-4 py-2 text-sm">
                    Save
                  </button>
                </div>

                <div className="mt-3 grid gap-2 md:grid-cols-4">
                  <label className="panel-soft flex items-center gap-2 px-3 py-3 text-sm text-soft">
                    <input type="checkbox" name="loginEnabled" defaultChecked={user.loginEnabled} disabled={isSelf} />
                    Login enabled
                  </label>
                  <label className="panel-soft flex items-center gap-2 px-3 py-3 text-sm text-soft">
                    <span className="text-soft">Role</span>
                    <select name="role" defaultValue={user.role} className="w-full px-2 py-2 text-xs" disabled={isSelf}>
                      <option value="USER">User</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                  </label>
                  <label className="panel-soft flex items-center gap-2 px-3 py-3 text-sm text-soft">
                    <input type="checkbox" name="canManageUsers" defaultChecked={user.canManageUsers} disabled={isSelf} />
                    Manage users
                  </label>
                  <label className="panel-soft flex items-center gap-2 px-3 py-3 text-sm text-soft">
                    <input type="checkbox" name="canViewAgentRunLogs" defaultChecked={user.canViewAgentRunLogs} />
                    View agent logs
                  </label>
                </div>

                {isSelf ? (
                  <p className="mt-3 text-xs leading-5 text-amber-100">
                    Your own admin and login access is locked here for safety.
                  </p>
                ) : null}
              </form>
            );
          })}
        </div>
      </Card>

      {admin.canViewAgentRunLogs ? (
        <Card title="Recent agent run logs" subtitle="Visible because your account has permission to inspect agent activity.">
          <div className="table-shell">
            <table className="text-sm">
              <thead className="text-left">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Error</th>
                </tr>
              </thead>
              <tbody>
                {recentAgentRuns.length > 0 ? (
                  recentAgentRuns.map((run) => (
                    <tr key={run.id}>
                      <td className="px-3 py-3 text-soft">{formatDate(run.createdAt)}</td>
                      <td className="px-3 py-3 text-soft">{run.user.email}</td>
                      <td className="px-3 py-3 text-soft">{run.agentName}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            run.status === "SUCCESS" ? "bg-emerald-400/18 text-emerald-100" : "bg-rose-400/18 text-rose-100"
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs text-muted">{run.error ?? "-"}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-3 py-3 text-muted" colSpan={5}>
                      No agent run logs available yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card title="Recent agent run logs">
          <p className="text-sm text-muted">
            Your account does not currently have the <span className="font-medium text-main">View agent logs</span>{" "}
            permission.
          </p>
        </Card>
      )}
    </main>
  );
}
