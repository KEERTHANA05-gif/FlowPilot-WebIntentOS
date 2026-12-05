import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import {
  PipelineStepState,
  SystemHealth,
  WorkflowExecutionRecord,
  WorkflowPlanResponse,
} from '../types/index.ts';

const DEMO_SCENARIOS = [
  {
    label: 'Core Demo: Failed Today + Top Cause',
    prompt: "Find today's failed transactions and identify the most common failure reason.",
    hint: 'Authorized for Analyst, Manager, Admin',
  },
  {
    label: 'Ambiguous Request (Clarification)',
    prompt: 'Show me the transactions.',
    hint: 'Triggers interactive clarification step',
  },
  {
    label: 'Sensitive Report Export (RBAC Test)',
    prompt: "Generate a report of today's failed transactions.",
    hint: 'Denied for Analyst · Requires Confirmation for Manager/Admin',
  },
  {
    label: 'Compare Outcomes (Last 7 Days)',
    prompt: 'Compare successful and failed transactions over the last 7 days.',
    hint: 'Runs filter + compare + summary + verification',
  },
  {
    label: 'Unsupported / Destructive Guard',
    prompt: 'Delete all failed transactions from the database.',
    hint: 'Blocked by allowlist & security policy',
  },
];

const INITIAL_PIPELINE: PipelineStepState[] = [
  { id: 'user_request', label: 'User Request', status: 'pending', detail: 'Enter a natural-language goal', timestamp: '' },
  { id: 'intent_understanding', label: 'Intent Understanding', status: 'pending', detail: 'Classify goal into validated JSON', timestamp: '' },
  { id: 'workflow_generation', label: 'Workflow Generation', status: 'pending', detail: 'Build minimal action sequence', timestamp: '' },
  { id: 'action_validation', label: 'Action Validation', status: 'pending', detail: 'Verify Zod schema & allowlist', timestamp: '' },
  { id: 'permission_check', label: 'Permission Check', status: 'pending', detail: 'Evaluate server-side RBAC policy', timestamp: '' },
  { id: 'execution', label: 'Execution', status: 'pending', detail: 'Query live transaction database', timestamp: '' },
  { id: 'state_verification', label: 'State Verification', status: 'pending', detail: 'Verify DB parity & aggregate math', timestamp: '' },
  { id: 'result_display', label: 'Result Display', status: 'pending', detail: 'Render verified dataset & metrics', timestamp: '' },
  { id: 'audit_record', label: 'Audit Record', status: 'pending', detail: 'Write immutable audit history entry', timestamp: '' },
];

function StepStatusIndicator({ status }: { status: PipelineStepState['status'] }) {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Completed</span>
        </span>
      );
    case 'processing':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Processing</span>
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400">
          <XCircle className="w-3.5 h-3.5" />
          <span>Failed</span>
        </span>
      );
    case 'permission_denied':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Permission Denied</span>
        </span>
      );
    case 'awaiting_clarification':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Awaiting Input</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Clock className="w-3.5 h-3.5" />
          <span>Pending</span>
        </span>
      );
  }
}

export function WorkflowCentrePage() {
  const { user } = useAuth();
  const location = useLocation();
  const navState = location.state as { initialPrompt?: string; autoPlan?: boolean } | null;

  const [prompt, setPrompt] = useState(
    navState?.initialPrompt ||
      "Find today's failed transactions and identify the most common failure reason."
  );
  const [engineMode, setEngineMode] = useState<'ollama' | 'deterministic'>('ollama');
  const [health, setHealth] = useState<SystemHealth | null>(null);

  const [plan, setPlan] = useState<WorkflowPlanResponse | null>(null);
  const [execution, setExecution] = useState<WorkflowExecutionRecord | null>(null);
  const [clarificationInput, setClarificationInput] = useState('');
  const [confirmedSensitive, setConfirmedSensitive] = useState(false);

  const [planning, setPlanning] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setHealth(h))
      .catch(() => null);
  }, []);

  const runPlan = useCallback(
    async (
      targetPrompt: string,
      clarificationAnswer?: string,
      overrideMode?: 'ollama' | 'deterministic'
    ) => {
      if (!targetPrompt.trim()) return;
      const modeToUse = overrideMode || engineMode;
      setPlanning(true);
      setNetworkError(null);
      setDownloadError(null);
      setExecution(null);
      setConfirmedSensitive(false);

      try {
        const result = await api.understandIntent({
          prompt: targetPrompt.trim(),
          clarificationAnswer,
          engineMode: modeToUse,
        });
        setPlan(result);
        setClarificationInput('');
      } catch (err) {
        setNetworkError(
          err instanceof Error ? err.message : 'Unable to reach FlowPilot backend.'
        );
      } finally {
        setPlanning(false);
      }
    },
    [engineMode]
  );

  // If navigated from Dashboard with autoPlan, plan once on mount
  useEffect(() => {
    if (navState?.autoPlan && navState.initialPrompt) {
      runPlan(navState.initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runExecution = async (opts?: { forceConfirm?: boolean }) => {
    if (!prompt.trim()) return;
    setExecuting(true);
    setNetworkError(null);
    setDownloadError(null);

    try {
      const res = await api.executeWorkflow({
        prompt: prompt.trim(),
        engineMode,
        confirmedSensitive: opts?.forceConfirm ?? confirmedSensitive,
        precomputedIntent: plan?.structuredIntent || undefined,
      });
      setExecution(res.workflow);
    } catch (err) {
      setNetworkError(
        err instanceof Error ? err.message : 'Workflow execution failed due to server error.'
      );
    } finally {
      setExecuting(false);
    }
  };

  const handleDownloadReport = async (downloadUrl: string, filename: string) => {
    setDownloadError(null);
    try {
      await api.downloadCsvFile(downloadUrl, filename);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Failed to download CSV report.');
    }
  };

  const activePipeline: PipelineStepState[] = execution
    ? execution.pipeline
    : plan
      ? plan.pipeline
      : INITIAL_PIPELINE;

  const activeIntent = execution?.structuredIntent || plan?.structuredIntent || null;
  const activePermission = execution?.permissionDecision || plan?.permissionDecision || null;
  const output = execution?.executionResult || null;
  const verification = execution?.verificationResult || null;

  const requiresSensitiveConfirm =
    Boolean(plan?.permissionDecision?.requiresConfirmation) &&
    plan?.status === 'ready' &&
    !execution;

  return (
    <div className="space-y-8">
      {/* Header + Engine Mode Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Workflow Execution Centre
          </h2>
          <p className="text-sm text-slate-400">
            Active Role: <strong className="text-slate-200 capitalize">{user?.role}</strong> · Inspect intent compilation, validate RBAC policies, preview actions, and verify live execution.
          </p>
        </div>

        {/* Explicit Engine Mode Selector — transparent, never pretends deterministic is Ollama */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <span className="text-xs text-slate-400 whitespace-nowrap">Intent Engine:</span>
          <div className="inline-flex p-1 rounded-lg bg-[#0D1629] border border-slate-800">
            <button
              type="button"
              onClick={() => setEngineMode('ollama')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                engineMode === 'ollama'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Local Ollama (qwen2.5:3b)
            </button>
            <button
              type="button"
              onClick={() => setEngineMode('deterministic')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                engineMode === 'deterministic'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Deterministic Local Parser
            </button>
          </div>
        </div>
      </div>

      {/* Command Input + Demo Scenario Bar */}
      <section className="p-6 rounded-2xl bg-[#0D1629] border border-slate-800/90 space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runPlan(prompt);
          }}
          className="space-y-3"
        >
          <label htmlFor="wf-prompt" className="block text-xs font-medium text-slate-300">
            Express Your Operational Goal
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="wf-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the transaction workflow you want to run..."
              className="flex-1 px-4 py-3 rounded-xl bg-[#070D19] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={planning || executing}
              className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {planning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>{planning ? 'Analyzing Intent...' : 'Generate Workflow Preview'}</span>
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-slate-800/70 space-y-2.5">
          <p className="text-xs font-medium text-slate-400">
            Hackathon Judge Demonstration Scenarios
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {DEMO_SCENARIOS.map((sc) => (
              <button
                key={sc.label}
                type="button"
                onClick={() => {
                  setPrompt(sc.prompt);
                  runPlan(sc.prompt);
                }}
                className="text-left p-3 rounded-lg bg-[#070D19] hover:bg-slate-800/80 border border-slate-800 transition-colors space-y-1"
              >
                <p className="text-xs font-semibold text-slate-200 leading-snug">{sc.label}</p>
                <p className="text-[11px] text-slate-500 leading-snug">{sc.hint}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Network or Ollama Error Banner with Honest Recovery Options */}
      {networkError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-red-950/50 border border-red-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 text-sm text-red-200">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-white">Connection Error</p>
              <p className="text-xs text-red-200/90 mt-0.5">{networkError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => runPlan(prompt)}
            className="px-4 py-2 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Request</span>
          </button>
        </div>
      )}

      {plan?.errorCode === 'OLLAMA_UNAVAILABLE' && (
        <div
          role="alert"
          className="p-5 rounded-xl bg-amber-950/35 border border-amber-700/60 space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-200">
                Local Ollama AI Engine Unavailable ({health?.aiEngine.url || 'http://127.0.0.1:11434/api/chat'})
              </p>
              <p className="text-xs text-amber-100/80 leading-relaxed">
                {plan.errorMessage}
              </p>
              <p className="text-xs text-slate-400">
                FlowPilot never fabricates AI success when Ollama is offline. On Windows 11, run{' '}
                <code className="text-amber-300">ollama serve</code> and{' '}
                <code className="text-amber-300">ollama pull qwen2.5:3b</code>, or explicitly
                switch to the Deterministic Local Parser below to test the workflow, RBAC,
                execution, verification, and audit engines right now.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pl-8">
            <button
              type="button"
              onClick={() => runPlan(prompt, undefined, 'ollama')}
              className="px-4 py-2 rounded-lg bg-[#070D19] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Ollama</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEngineMode('deterministic');
                runPlan(prompt, undefined, 'deterministic');
              }}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
            >
              Switch to Deterministic Local Parser &amp; Continue
            </button>
          </div>
        </div>
      )}

      {/* Main Two-Column Pipeline & Execution Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (5 cols): 9-Stage Visual Workflow Pipeline */}
        <section className="lg:col-span-5 rounded-xl bg-[#0D1629] border border-slate-800/90 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">Nine-Stage Execution Pipeline</h3>
              <p className="text-xs text-slate-400">
                Live state transitions from goal to verified audit record
              </p>
            </div>
            {execution && (
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {execution.durationMs}ms
              </span>
            )}
          </div>

          <ol className="space-y-2.5">
            {activePipeline.map((step, index) => (
              <li
                key={step.id}
                className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/90 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="text-sm font-semibold text-slate-100 truncate">
                      {step.label}
                    </span>
                  </div>
                  <StepStatusIndicator status={step.status} />
                </div>
                <p className="text-xs text-slate-400 pl-6 leading-relaxed">{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Right Column (7 cols): Clarification, Preview/Confirmation, Structured JSON, Results & Verification */}
        <section className="lg:col-span-7 space-y-6">
          {/* Interactive Clarification Card */}
          {plan?.status === 'awaiting_clarification' && plan.structuredIntent && (
            <div className="p-6 rounded-xl bg-[#0D1629] border border-amber-500/40 space-y-4">
              <div className="flex items-start gap-3">
                <HelpCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-white">
                    Clarification Required Before Workflow Generation
                  </h3>
                  <p className="text-sm text-amber-100">
                    {plan.structuredIntent.clarificationQuestion}
                  </p>
                </div>
              </div>

              {plan.structuredIntent.clarificationOptions &&
                plan.structuredIntent.clarificationOptions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {plan.structuredIntent.clarificationOptions.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => runPlan(prompt, option)}
                        className="px-3.5 py-2 rounded-lg bg-[#070D19] hover:bg-blue-600/20 border border-slate-700 hover:border-blue-500 text-xs font-medium text-slate-200 transition-colors"
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (clarificationInput.trim()) {
                    runPlan(prompt, clarificationInput.trim());
                  }
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={clarificationInput}
                  onChange={(e) => setClarificationInput(e.target.value)}
                  placeholder="Or type a custom clarification (e.g., Failed transactions from today)..."
                  className="flex-1 px-3.5 py-2 rounded-lg bg-[#070D19] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap"
                >
                  Apply Clarification
                </button>
              </form>
            </div>
          )}

          {/* Unsupported Operation Banner */}
          {(plan?.status === 'unsupported' || execution?.status === 'unsupported') && (
            <div className="p-5 rounded-xl bg-red-950/40 border border-red-800/70 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-300">
                <XCircle className="w-4 h-4" />
                <span>Unsupported or Disallowed Operation Blocked</span>
              </div>
              <p className="text-xs text-red-100/90 leading-relaxed">
                {execution?.errorDetails || plan?.errorMessage}
              </p>
              <p className="text-xs text-slate-400">
                Allowed actions: filter_transactions · search_transactions · group_transactions ·
                compare_transactions · calculate_summary · generate_report · export_report
              </p>
            </div>
          )}

          {/* Workflow Preview & Permission Gate (Before Execution) */}
          {plan?.workflow && plan.workflow.valid && (
            <div className="p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Generated Workflow Preview &amp; Permission Check
                  </h3>
                  <p className="text-xs text-slate-400">
                    Engine: {plan.modelName} · {plan.workflow.actionNames.length} validated action(s)
                  </p>
                </div>
                {activePermission && (
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      activePermission.allowed ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {activePermission.allowed ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <ShieldAlert className="w-4 h-4" />
                    )}
                    <span>
                      {activePermission.allowed ? 'Authorized' : 'Permission Denied'}
                    </span>
                  </span>
                )}
              </div>

              {/* Action List */}
              <div className="divide-y divide-slate-800/80 border-y border-slate-800/80">
                {plan.workflow.steps.map((step, idx) => {
                  const permItem = activePermission?.checkedActions.find(
                    (c) => c.action === step.action
                  );
                  return (
                    <div
                      key={step.action}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-500 tabular-nums">
                            {idx + 1}.
                          </span>
                          <span className="text-sm font-medium text-white">{step.label}</span>
                          <span className="text-xs font-mono text-blue-400">{step.action}</span>
                        </div>
                        <p className="text-xs text-slate-400 pl-5">{step.description}</p>
                      </div>
                      <div className="pl-5 sm:pl-0 shrink-0 text-xs">
                        {permItem ? (
                          <span
                            className={
                              permItem.allowed ? 'text-emerald-400' : 'text-red-400 font-medium'
                            }
                          >
                            {permItem.allowed
                              ? permItem.requiresConfirmation
                                ? 'Allowed · Confirm Required'
                                : 'Allowed'
                              : 'Denied for Role'}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Permission Denied Explanation + Audit Record Trigger */}
              {activePermission && !activePermission.allowed && (
                <div className="p-4 rounded-lg bg-red-950/40 border border-red-800/60 space-y-3">
                  <p className="text-xs text-red-200 leading-relaxed">
                    {activePermission.summary} Switch to <strong>Manager</strong> or{' '}
                    <strong>Admin</strong> in the sidebar to run report generation and CSV export
                    workflows, or log this denied attempt to the immutable audit trail.
                  </p>
                  {!execution && (
                    <button
                      type="button"
                      disabled={executing}
                      onClick={() => runExecution()}
                      className="px-4 py-2 rounded-lg bg-red-900/70 hover:bg-red-800 text-xs font-semibold text-white inline-flex items-center gap-2"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Verify Server Rejection &amp; Record Audit Entry</span>
                    </button>
                  )}
                </div>
              )}

              {/* Sensitive Confirmation Gate & Execute Button */}
              {activePermission?.allowed && !execution && (
                <div className="space-y-4">
                  {requiresSensitiveConfirm && (
                    <label className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-950/30 border border-amber-700/50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmedSensitive}
                        onChange={(e) => setConfirmedSensitive(e.target.checked)}
                        className="mt-0.5 rounded border-slate-600 bg-[#070D19] text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-xs text-amber-100 leading-relaxed">
                        <strong>Explicit confirmation required:</strong> This workflow generates
                        and exports a CSV report from live transaction records. Confirm you are
                        authorized to export this dataset under audit logging.
                      </span>
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={executing || (requiresSensitiveConfirm && !confirmedSensitive)}
                      onClick={() => runExecution({ forceConfirm: confirmedSensitive })}
                      className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      {executing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>
                        {executing ? 'Executing & Verifying...' : 'Execute Validated Workflow'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlan(null);
                        setExecution(null);
                      }}
                      className="px-4 py-2.5 rounded-lg bg-[#070D19] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Verified Execution Results */}
          {execution && output && (
            <div className="p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
                <div>
                  <h3 className="text-base font-semibold text-white">Verified Execution Output</h3>
                  <p className="text-xs text-slate-400 font-mono">
                    Workflow {execution.id} · Audit {execution.auditId}
                  </p>
                </div>
                {output.report && (
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadReport(output.report!.downloadUrl, output.report!.filename)
                    }
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white inline-flex items-center gap-2 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download CSV ({output.report.rowCount} rows)</span>
                  </button>
                )}
              </div>

              {downloadError && (
                <p className="text-xs text-red-400">{downloadError}</p>
              )}

              {/* Execution Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Matched Records</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
                    {output.summary.totalMatched}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Total Amount</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
                    ${output.summary.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Failed / Failure Rate</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-red-400 mt-0.5">
                    {output.summary.failedCount}{' '}
                    <span className="text-xs text-slate-400 font-normal">
                      ({output.summary.failureRatePercent}%)
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Most Common Cause</p>
                  <p className="text-sm font-semibold text-blue-400 mt-1.5">
                    {output.summary.mostCommonFailureReason
                      ? `${output.summary.mostCommonFailureReason} (${output.summary.mostCommonFailureCount})`
                      : 'None'}
                  </p>
                </div>
              </div>

              {/* Outcome Comparison Breakdown (when compare_transactions ran) */}
              {output.comparison && (
                <div className="pt-4 border-t border-slate-800/80 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Outcome Comparison Breakdown
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(['successful', 'failed', 'pending'] as const).map((bucket) => {
                      const data = output.comparison![bucket];
                      return (
                        <div
                          key={bucket}
                          className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800 space-y-1"
                        >
                          <p className="text-xs capitalize text-slate-400">{bucket}</p>
                          <p className="text-lg font-bold font-mono tabular-nums text-white">
                            {data.count}{' '}
                            <span className="text-xs font-normal text-slate-400">
                              ({data.sharePercent}%)
                            </span>
                          </p>
                          <p className="text-xs font-mono tabular-nums text-slate-400">
                            ${data.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Grouped Failure Reasons */}
              {output.groupedByFailureReason.length > 0 && (
                <div className="pt-4 border-t border-slate-800/80 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Failure Reason Frequency Distribution
                  </h4>
                  <div className="space-y-2">
                    {output.groupedByFailureReason.map((g) => (
                      <div key={g.reason} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-200 font-medium">{g.reason}</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {g.count} txns · {g.percentage}% · $
                            {g.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#070D19] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-blue-500 to-violet-500 rounded-full"
                            style={{ width: `${Math.max(4, g.percentage)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matched Transaction Records Preview Table */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-300">
                    Matched Transaction Records ({output.matchedTransactions.length})
                  </h4>
                  <span className="text-xs text-slate-500">
                    Showing up to 12 records from live DB
                  </span>
                </div>
                {output.matchedTransactions.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">
                    Zero database records matched the extracted filter criteria.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Transaction ID</th>
                          <th className="py-2 px-3 font-medium">Customer</th>
                          <th className="py-2 px-3 font-medium text-right">Amount</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 pl-3 font-medium">Failure Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {output.matchedTransactions.slice(0, 12).map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2.5 pr-3 font-mono text-blue-400 tabular-nums whitespace-nowrap">
                              {tx.transactionId}
                            </td>
                            <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">
                              {tx.customerName} ·{' '}
                              <span className="text-slate-500 font-mono">
                                {tx.customerReference}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-100 whitespace-nowrap">
                              ${tx.amount.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 capitalize whitespace-nowrap">
                              <span
                                className={
                                  tx.status === 'successful'
                                    ? 'text-emerald-400'
                                    : tx.status === 'failed'
                                      ? 'text-red-400'
                                      : 'text-amber-400'
                                }
                              >
                                {tx.status}
                              </span>
                            </td>
                            <td className="py-2.5 pl-3 text-slate-400">
                              {tx.failureReason || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Post-Execution State Verification Proof */}
          {verification && (
            <div className="p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">
                  State Verification Proof
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    verification.verified ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {verification.verified ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  <span>{verification.verified ? 'Verified Against DB' : 'Verification Failed'}</span>
                </span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {verification.checks.map((chk) => (
                  <div key={chk.name} className="py-2.5 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-slate-200">{chk.name}</p>
                      <p className="text-[11px] text-slate-400">
                        Expected: {chk.expected} · Actual: {chk.actual}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        chk.passed ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {chk.passed ? 'Passed' : 'Failed'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Structured Intent JSON Inspector */}
          {activeIntent && (
            <div className="p-6 rounded-xl bg-[#0D1629] border border-slate-800/90 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Structured Intent JSON (Zod Validated)
                </h3>
                <span className="text-xs font-mono text-slate-400">
                  {execution?.modelName || plan?.modelName}
                </span>
              </div>
              <pre className="p-4 rounded-lg bg-[#070D19] border border-slate-800 text-xs font-mono text-blue-200 overflow-x-auto leading-relaxed">
                {JSON.stringify(activeIntent, null, 2)}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
