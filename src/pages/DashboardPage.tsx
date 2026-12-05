import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import {
  SystemHealth,
  TransactionAnalytics,
  TransactionSummary,
  WorkflowExecutionRecord,
} from '../types/index.ts';

const EXAMPLE_PROMPTS = [
  "Find today's failed transactions and identify the most common failure reason.",
  'Compare successful and failed transactions over the last 7 days.',
  "Generate a report of today's failed transactions.",
  'Show all failed Credit Card transactions.',
  'Show me the transactions.',
];

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [prompt, setPrompt] = useState(EXAMPLE_PROMPTS[0]);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [summary, setSummary] = useState<TransactionSummary | null>(null);
  const [analytics, setAnalytics] = useState<TransactionAnalytics | null>(null);
  const [recentWorkflows, setRecentWorkflows] = useState<WorkflowExecutionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, s, a, wf] = await Promise.all([
        api.getHealth(),
        api.getTransactionSummary(),
        api.getTransactionAnalytics({ date: 'all' }),
        api.getWorkflowHistory(),
      ]);
      setHealth(h);
      setSummary(s);
      setAnalytics(a);
      setRecentWorkflows(wf.workflows.slice(0, 6));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load dashboard metrics from backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRunCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    navigate('/workflow', { state: { initialPrompt: prompt.trim(), autoPlan: true } });
  };

  return (
    <div className="space-y-8">
      {/* Welcome + System Connectivity Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Welcome back, {user?.name.split(' ')[0]}
          </h2>
          <p className="text-sm text-slate-400">
            {user?.department} · Role: <span className="capitalize text-slate-200">{user?.role}</span> · Express an operational goal to compile and execute a verified workflow.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="self-start lg:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0E172A] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Status</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/50 border border-red-800/70 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-1.5 rounded-lg bg-red-900/60 hover:bg-red-800 text-xs font-medium text-white shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Natural-Language Command Centre (Focal Anchor) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0F1B35] via-[#0D1629] to-[#131630] border border-blue-500/25 p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-white">
              Natural-Language Command Centre
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Describe your objective. FlowPilot interprets intent, builds the shortest valid workflow, validates permissions, and verifies results.
            </p>
          </div>
          <Link
            to="/workflow"
            className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <span>Open Execution Centre</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <form onSubmit={handleRunCommand} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Find today's failed transactions and identify the most common failure reason."
              aria-label="Natural-language workflow goal"
              className="flex-1 px-4 py-3 rounded-xl bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4" />
              <span>Run Workflow</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 mr-1">Example prompts:</span>
            {EXAMPLE_PROMPTS.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setPrompt(example)}
                className="text-left px-3 py-1.5 rounded-lg bg-[#070D19]/90 hover:bg-slate-800/80 border border-slate-800 text-xs text-slate-300 hover:text-white transition-colors"
              >
                {example}
              </button>
            ))}
          </div>
        </form>
      </section>

      {/* Live Infrastructure Status Row (Real Health Probes) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="System connection status">
        <div className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 flex items-start gap-3.5">
          <Server className="w-5 h-5 text-blue-400 mt-0.5 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-slate-400">Backend API Server</p>
            <div className="flex items-center gap-2">
              {health?.backend.status === 'connected' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <p className="text-sm font-semibold text-white">
                {health ? 'Connected' : loading ? 'Checking...' : 'Unreachable'}
              </p>
            </div>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {health ? `Uptime ${health.backend.uptimeSeconds}s · Express REST` : 'Probing /api/health'}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 flex items-start gap-3.5">
          <Database className="w-5 h-5 text-violet-400 mt-0.5 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-slate-400">Database Storage</p>
            <div className="flex items-center gap-2">
              {health?.database.mongodbConnected ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <p className="text-sm font-semibold text-white truncate">
                {health?.database.mongodbConnected
                  ? 'MongoDB Connected'
                  : health
                    ? 'Local Persistent Store'
                    : 'Checking...'}
              </p>
            </div>
            <p className="text-xs text-slate-500 truncate">
              {health?.database.mongodbConnected
                ? health.database.mongodbUri
                : 'MongoDB offline — using file-backed JSON DB'}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0D1629] border border-slate-800/90 flex items-start gap-3.5">
          <Cpu className="w-5 h-5 text-blue-400 mt-0.5 shrink-0" />
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-slate-400">Local AI Engine (Ollama)</p>
            <div className="flex items-center gap-2">
              {health?.aiEngine.available && health.aiEngine.modelInstalled ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <p className="text-sm font-semibold text-white truncate">
                {health?.aiEngine.available
                  ? health.aiEngine.modelInstalled
                    ? `Ready (${health.aiEngine.model})`
                    : 'Model Not Pulled'
                  : health
                    ? 'Ollama Unreachable'
                    : 'Checking...'}
              </p>
            </div>
            <p className="text-xs text-slate-500 truncate">
              {health?.aiEngine.available
                ? health.aiEngine.url
                : 'Start Ollama locally or select offline parser in Workflow Centre'}
            </p>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Transaction KPIs">
        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-2">
          <p className="text-xs text-slate-400">Total Transactions</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white">
            {summary ? summary.totalTransactions : '—'}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {summary ? `$${summary.totalVolume.toLocaleString()} total volume` : 'Loading...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-2">
          <p className="text-xs text-slate-400">Successful Transactions</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-400">
            {summary ? summary.successfulTransactions : '—'}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {summary ? `${summary.pendingTransactions} pending settlement` : 'Loading...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-2">
          <p className="text-xs text-slate-400">Failed Transactions</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-red-400">
            {summary ? summary.failedTransactions : '—'}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {summary
              ? `${summary.failureRate}% failure rate · ${summary.todayFailedCount} today`
              : 'Loading...'}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-2">
          <p className="text-xs text-slate-400">Workflows Executed</p>
          <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-blue-400">
            {summary ? summary.workflowsExecuted : '—'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {summary?.mostCommonFailureReason
              ? `Top cause: ${summary.mostCommonFailureReason}`
              : 'Audited & verified runs'}
          </p>
        </div>
      </section>

      {/* Analytics Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Daily Transaction Trend</h3>
              <p className="text-xs text-slate-400">
                Successful versus failed transactions calculated from live database records
              </p>
            </div>
            <Link to="/analytics" className="text-xs text-blue-400 hover:text-blue-300">
              Full Analytics
            </Link>
          </div>
          <div className="h-64 w-full">
            {analytics && analytics.dailyTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.dailyTrends}>
                  <defs>
                    <linearGradient id="gradSuccess" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradFailed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1221',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="successful"
                    name="Successful"
                    stroke="#3B82F6"
                    fill="url(#gradSuccess)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="failed"
                    name="Failed"
                    stroke="#EF4444"
                    fill="url(#gradFailed)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading transaction trend data...
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-white">Failure Reason Distribution</h3>
            <p className="text-xs text-slate-400">
              Frequency of failure codes across all failed payments
            </p>
          </div>
          <div className="h-64 w-full">
            {analytics && analytics.failureReasonDistribution.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.failureReasonDistribution}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="reason"
                    width={126}
                    tick={{ fill: '#CBD5E1', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1221',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Failed Count" fill="#7C3AED" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No failed transaction distribution available.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Recent Workflow Activity */}
      <section className="rounded-xl bg-[#0D1629] border border-slate-800/90 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Recent Workflow Activity</h3>
            <p className="text-xs text-slate-400">
              Latest intent executions and verification outcomes recorded in the audit store
            </p>
          </div>
          <Link to="/audit" className="text-xs font-medium text-blue-400 hover:text-blue-300">
            View Full Audit Trail
          </Link>
        </div>

        {recentWorkflows.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-400">
              No workflows executed yet in this workspace.
            </p>
            <button
              type="button"
              onClick={() =>
                navigate('/workflow', {
                  state: { initialPrompt: EXAMPLE_PROMPTS[0], autoPlan: true },
                })
              }
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              Run Your First Intent Workflow
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Audit ID</th>
                  <th className="py-3 px-4 font-medium">Natural-Language Goal</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {recentWorkflows.map((wf) => (
                  <tr key={wf.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs text-blue-400 tabular-nums whitespace-nowrap">
                      {wf.auditId}
                    </td>
                    <td className="py-3 px-4 text-slate-200 max-w-md truncate">
                      {wf.originalRequest}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400 capitalize whitespace-nowrap">
                      {wf.userRole}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          wf.status === 'completed'
                            ? 'text-emerald-400 font-medium'
                            : wf.status === 'permission_denied' || wf.status === 'failed'
                              ? 'text-red-400 font-medium'
                              : 'text-amber-400 font-medium'
                        }
                      >
                        {wf.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-400 font-mono tabular-nums text-right whitespace-nowrap">
                      {new Date(wf.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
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
