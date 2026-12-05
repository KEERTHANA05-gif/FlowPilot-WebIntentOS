import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, RefreshCw } from 'lucide-react';
import { api } from '../services/api.ts';
import { AuditLogRecord } from '../types/index.ts';

export function AuditTrailPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [scope, setScope] = useState<'organization' | 'self'>('self');
  const [status, setStatus] = useState('all');
  const [role, setRole] = useState('all');
  const [date, setDate] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAuditLogs({
        status,
        role,
        date: date || 'all',
      });
      setLogs(res.auditLogs);
      setScope(res.scope);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit trail.');
    } finally {
      setLoading(false);
    }
  }, [status, role, date]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Workflow History &amp; Audit Trail
          </h2>
          <p className="text-sm text-slate-400">
            Immutable append-only ledger · Viewing{' '}
            <strong className="text-slate-200">
              {scope === 'organization' ? 'all organization records' : 'your own workflow history'}
            </strong>
            . Records cannot be modified or deleted by users.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAudit}
          disabled={loading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-lg bg-[#0D1629] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Ledger</span>
        </button>
      </div>

      {/* Filters */}
      <section className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-lg bg-[#070D19] border border-slate-800">
          {[
            { id: 'all', label: 'All Statuses' },
            { id: 'completed', label: 'Completed' },
            { id: 'permission_denied', label: 'Denied' },
            { id: 'awaiting_clarification', label: 'Clarification' },
            { id: 'unsupported', label: 'Unsupported' },
            { id: 'failed', label: 'Failed' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatus(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                status === item.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {scope === 'organization' && (
          <select
            aria-label="Filter audit logs by role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#070D19] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Roles</option>
            <option value="admin">Admin</option>
            <option value="manager">Manager</option>
            <option value="analyst">Analyst</option>
          </select>
        )}

        <input
          type="date"
          aria-label="Filter audit logs by date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#070D19] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
        />

        {date && (
          <button
            type="button"
            onClick={() => setDate('')}
            className="text-xs text-blue-400 hover:text-blue-300"
          >
            Clear date
          </button>
        )}
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-800 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Audit Ledger Table */}
      <section className="rounded-xl bg-[#0D1629] border border-slate-800/90 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading audit history...</div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Lock className="w-6 h-6 text-slate-600 mx-auto" />
            <p className="text-sm text-slate-300">No audit records match your filters.</p>
            <p className="text-xs text-slate-500">
              Execute a workflow in the Workflow Execution Centre to generate persistent audit entries.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {logs.map((entry) => {
              const isOpen = expandedId === entry.id;
              return (
                <div key={entry.id} className="p-4 sm:px-6 hover:bg-slate-800/20 transition-colors">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : entry.id)}
                    className="w-full text-left flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-blue-400 tabular-nums">
                          {entry.auditId}
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-300 font-medium">{entry.userName}</span>
                        <span className="text-slate-500 capitalize">({entry.userRole})</span>
                        <span className="text-slate-600">·</span>
                        <span className="font-mono text-slate-400">{entry.interpretedIntent}</span>
                      </div>
                      <p className="text-sm text-white truncate">{entry.originalRequest}</p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs">
                      <span
                        className={
                          entry.permissionResult === 'allowed'
                            ? 'text-emerald-400'
                            : entry.permissionResult === 'denied'
                              ? 'text-red-400 font-medium'
                              : 'text-slate-400'
                        }
                      >
                        RBAC: {entry.permissionResult}
                      </span>
                      <span
                        className={
                          entry.verificationStatus === 'verified'
                            ? 'text-emerald-400'
                            : entry.verificationStatus === 'failed'
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }
                      >
                        Verify: {entry.verificationStatus}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(entry.timestamp).toLocaleString([], {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="mt-4 pt-4 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <p className="text-slate-400 font-medium">Generated Actions</p>
                        <p className="font-mono text-slate-200">
                          {entry.generatedActions.length > 0
                            ? entry.generatedActions.join(' -> ')
                            : 'None'}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-slate-400 font-medium">Permission Evaluation</p>
                        <p className="text-slate-200">{entry.permissionDetails}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-slate-400 font-medium">Execution Outcome</p>
                        <p className="text-slate-200">{entry.executionResultSummary}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-slate-400 font-medium">Verification Details</p>
                        <p className="text-slate-200">{entry.verificationDetails}</p>
                      </div>
                      {entry.errorDetails && (
                        <div className="md:col-span-2 p-3 rounded-lg bg-red-950/40 border border-red-800/60 text-red-200">
                          <strong>Error Details:</strong> {entry.errorDetails}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
