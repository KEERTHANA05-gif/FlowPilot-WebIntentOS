import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lock, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import { RolePolicy, SafeUser, UserRole, WorkflowStepDef } from '../types/index.ts';

export function SecurityPermissionsPage() {
  const { user, refreshUser } = useAuth();

  const [roles, setRoles] = useState<RolePolicy[]>([]);
  const [actions, setActions] = useState<WorkflowStepDef[]>([]);
  const [currentPolicy, setCurrentPolicy] = useState<RolePolicy | null>(null);
  const [users, setUsers] = useState<SafeUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const permRes = await api.getPermissions();
      setRoles(permRes.roles);
      setActions(permRes.actions);
      setCurrentPolicy(permRes.currentPolicy);

      if (permRes.currentUser.role === 'admin') {
        const usersRes = await api.getUsers();
        setUsers(usersRes.users);
      } else {
        setUsers([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load RBAC policies.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurityData();
  }, [loadSecurityData, user?.role]);

  const handleRoleChange = async (targetUserId: string, nextRole: UserRole) => {
    setStatusMessage(null);
    setError(null);
    try {
      const res = await api.updateUserRole(targetUserId, nextRole);
      setUsers((prev) => prev.map((u) => (u.id === targetUserId ? res.user : u)));
      setStatusMessage(`Updated ${res.user.name}'s role to ${res.user.role} (verified server-side).`);
      await refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold text-white tracking-tight">
          Security &amp; Role-Based Access Control
        </h2>
        <p className="text-sm text-slate-400">
          Every workflow action is validated independently on the backend using JWT identity and fresh database role lookups.
        </p>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-800/70 text-xs text-emerald-200">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-800/70 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Authenticated Identity Summary */}
      {currentPolicy && (
        <section className="p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              <span>Server-Verified Session Identity</span>
            </div>
            <h3 className="text-lg font-bold text-white">
              {user?.name} · {currentPolicy.displayName}
            </h3>
            <p className="text-xs text-slate-400 max-w-2xl">{currentPolicy.description}</p>
          </div>
          <div className="text-xs font-mono text-slate-400 space-y-1 shrink-0">
            <p>Account: {user?.email}</p>
            <p>Allowed Actions: {currentPolicy.allowedActions.length} / {actions.length}</p>
          </div>
        </section>
      )}

      {/* Action Allowlist x Role Matrix */}
      <section className="rounded-xl bg-[#0D1629] border border-slate-800/90 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h3 className="text-base font-semibold text-white">
            Action Allowlist &amp; Permission Matrix
          </h3>
          <p className="text-xs text-slate-400">
            Actions outside this strict allowlist are unconditionally rejected prior to execution.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-3.5 px-6 font-medium">Allowed Action</th>
                <th className="py-3.5 px-4 font-medium">Confirmation Gate</th>
                {roles.map((r) => (
                  <th key={r.role} className="py-3.5 px-4 font-medium text-center capitalize">
                    {r.role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Loading RBAC policy matrix...
                  </td>
                </tr>
              ) : (
                actions.map((act) => (
                  <tr key={act.action} className="hover:bg-slate-800/20">
                    <td className="py-3.5 px-6">
                      <p className="font-mono text-blue-400">{act.action}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{act.description}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {act.sensitive ? (
                        <span className="text-amber-400 font-medium">Explicit Confirmation</span>
                      ) : (
                        <span className="text-slate-500">Standard</span>
                      )}
                    </td>
                    {roles.map((r) => {
                      const allowed = r.allowedActions.includes(act.action);
                      return (
                        <td key={r.role} className="py-3.5 px-4 text-center">
                          {allowed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <Check className="w-3.5 h-3.5" />
                              <span>Allow</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-400/90">
                              <X className="w-3.5 h-3.5" />
                              <span>Deny</span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Admin-Only User Role Management */}
      <section className="rounded-xl bg-[#0D1629] border border-slate-800/90 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">User Account Governance</h3>
            <p className="text-xs text-slate-400">
              Assign roles across FlowPilot users (enforced by server-side Admin middleware)
            </p>
          </div>
          <span className="text-xs text-slate-400">Admin Only</span>
        </div>

        {user?.role !== 'admin' ? (
          <div className="p-8 text-center space-y-2">
            <Lock className="w-5 h-5 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">
              Administrator role required to view and manage user accounts.
            </p>
            <p className="text-xs text-slate-500">
              Switch to the <strong>Admin</strong> demo role in the sidebar to test server-side user governance.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-6 font-medium">User</th>
                  <th className="py-3 px-4 font-medium">Department</th>
                  <th className="py-3 px-4 font-medium">Current Role</th>
                  <th className="py-3 px-6 font-medium text-right">Update Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3.5 px-6">
                      <p className="text-slate-100 font-medium">{u.name}</p>
                      <p className="text-slate-400 font-mono text-[11px]">{u.email}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{u.department}</td>
                    <td className="py-3.5 px-4 capitalize font-medium text-blue-400">
                      {u.role}
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <select
                        aria-label={`Change role for ${u.name}`}
                        value={u.role}
                        disabled={u.id === user.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="px-3 py-1.5 rounded-lg bg-[#070D19] border border-slate-700 text-xs text-slate-200 disabled:opacity-50"
                      >
                        <option value="analyst">Analyst</option>
                        <option value="manager">Manager</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
