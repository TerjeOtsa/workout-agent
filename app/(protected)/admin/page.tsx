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
      <Card
        title="Admin - Email Logins and Permissions"
        subtitle="Control who can sign in and grant extra permissions per account."
      >
        <div className="grid gap-2 text-xs text-slate-700 md:grid-cols-3">
          <p>
            <span className="font-semibold">Login enabled:</span> account can sign in with email/password.
          </p>
          <p>
            <span className="font-semibold">Role = Admin:</span> elevated account type.
          </p>
          <p>
            <span className="font-semibold">Manage users:</span> can access this admin page and update permissions.
          </p>
        </div>
      </Card>

      <Card title="User Access Control">
        <div className="space-y-3">
          {users.map((user) => {
            const isSelf = user.id === admin.id;
            return (
              <form
                key={user.id}
                action={updateUserAccessAction}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <input type="hidden" name="targetUserId" value={user.id} />
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{user.email}</p>
                    <p className="text-xs text-slate-600">
                      {user.name ? `${user.name} | ` : ""}Created {formatDate(user.createdAt)} | Last update{" "}
                      {formatDate(user.updatedAt)}
                    </p>
                  </div>
                  <button
                    type="submit"
                    className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Save
                  </button>
                </div>

                <div className="mt-3 grid gap-2 text-sm md:grid-cols-4">
                  <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-2">
                    <input type="checkbox" name="loginEnabled" defaultChecked={user.loginEnabled} disabled={isSelf} />
                    Login enabled
                  </label>
                  <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-2">
                    <span className="text-slate-700">Role</span>
                    <select
                      name="role"
                      defaultValue={user.role}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                      disabled={isSelf}
                    >
                      <option value="USER">User</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-2">
                    <input
                      type="checkbox"
                      name="canManageUsers"
                      defaultChecked={user.canManageUsers}
                      disabled={isSelf}
                    />
                    Manage users
                  </label>
                  <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-2">
                    <input
                      type="checkbox"
                      name="canViewAgentRunLogs"
                      defaultChecked={user.canViewAgentRunLogs}
                    />
                    View agent logs
                  </label>
                </div>

                {isSelf ? (
                  <p className="mt-2 text-xs text-amber-700">
                    Your own admin and login access is locked for safety in this screen.
                  </p>
                ) : null}
              </form>
            );
          })}
        </div>
      </Card>

      {admin.canViewAgentRunLogs ? (
        <Card title="Recent Agent Run Logs" subtitle="Visible because your account has the View agent logs permission.">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-slate-700">
                <tr>
                  <th className="px-2 py-1">Time</th>
                  <th className="px-2 py-1">User</th>
                  <th className="px-2 py-1">Agent</th>
                  <th className="px-2 py-1">Status</th>
                  <th className="px-2 py-1">Error</th>
                </tr>
              </thead>
              <tbody>
                {recentAgentRuns.length > 0 ? (
                  recentAgentRuns.map((run) => (
                    <tr key={run.id} className="border-t border-slate-200">
                      <td className="px-2 py-2 text-slate-800">{formatDate(run.createdAt)}</td>
                      <td className="px-2 py-2 text-slate-800">{run.user.email}</td>
                      <td className="px-2 py-2 text-slate-800">{run.agentName}</td>
                      <td className="px-2 py-2">
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium ${
                            run.status === "SUCCESS" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-xs text-slate-700">{run.error ?? "-"}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-2 py-2 text-slate-600" colSpan={5}>
                      No agent run logs available yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card title="Recent Agent Run Logs">
          <p className="text-sm text-slate-600">
            Your account does not currently have the <span className="font-medium">View agent logs</span> permission.
          </p>
        </Card>
      )}
    </main>
  );
}
