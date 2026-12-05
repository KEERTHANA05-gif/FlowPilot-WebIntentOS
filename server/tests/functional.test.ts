import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { createApp } from '../../server.ts';
import { db } from '../config/db.ts';
import { validateRawIntentPayload } from '../services/intentEngine.ts';
import { buildWorkflow } from '../services/workflowBuilder.ts';
import { evaluateWorkflowPermissions } from '../services/permissionEngine.ts';
import { executeWorkflowActions } from '../services/executionEngine.ts';
import { verifyWorkflowExecution } from '../services/verificationEngine.ts';

let server: http.Server;
let baseUrl = '';
let analystToken = '';
let managerToken = '';
let adminToken = '';

async function apiJson<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  await db.init();
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('1. Authentication: demo login, JWT verification, and unauthorized protection', async () => {
  const unauth = await apiJson<{ error: string }>('/api/auth/me');
  assert.equal(unauth.status, 401);

  const analystRes = await apiJson<{ token: string; user: { role: string; email: string } }>(
    '/api/auth/demo-login',
    { method: 'POST', body: { role: 'analyst' } }
  );
  assert.equal(analystRes.status, 200);
  assert.equal(analystRes.data.user.role, 'analyst');
  analystToken = analystRes.data.token;

  const managerRes = await apiJson<{ token: string; user: { role: string } }>(
    '/api/auth/demo-login',
    { method: 'POST', body: { role: 'manager' } }
  );
  assert.equal(managerRes.status, 200);
  managerToken = managerRes.data.token;

  const adminRes = await apiJson<{ token: string; user: { role: string } }>(
    '/api/auth/demo-login',
    { method: 'POST', body: { role: 'admin' } }
  );
  assert.equal(adminRes.status, 200);
  adminToken = adminRes.data.token;

  const meRes = await apiJson<{ user: { role: string } }>('/api/auth/me', {
    token: analystToken,
  });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.role, 'analyst');
});

test('2. Intent interpretation: extracts failed status, today filter, and minimal actions', async () => {
  const res = await apiJson<{
    ok: boolean;
    structuredIntent: {
      intent: string;
      actions: string[];
      filters: { status: string; date: string };
      requiresClarification: boolean;
    };
  }>('/api/intent/understand', {
    method: 'POST',
    token: analystToken,
    body: {
      prompt: "Find today's failed transactions and identify the most common failure reason.",
      engineMode: 'deterministic',
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.structuredIntent.filters.status, 'failed');
  assert.equal(res.data.structuredIntent.filters.date, 'today');
  assert.equal(res.data.structuredIntent.requiresClarification, false);
  assert.ok(res.data.structuredIntent.actions.includes('filter_transactions'));
  assert.ok(res.data.structuredIntent.actions.includes('group_transactions'));
});

test('3. Invalid AI responses: rejects malformed JSON and non-allowlisted actions', () => {
  const malformed = validateRawIntentPayload('not valid json {', 'ollama', 'qwen2.5:3b');
  assert.equal(malformed.ok, false);
  assert.equal(malformed.errorCode, 'INVALID_AI_JSON');

  const injectedAction = validateRawIntentPayload(
    JSON.stringify({
      intent: 'drop_data',
      actions: ['filter_transactions', 'drop_database_table'],
      filters: {},
      requiresClarification: false,
      clarificationQuestion: null,
      expectedResult: 'Malicious action',
    }),
    'ollama',
    'qwen2.5:3b'
  );
  assert.equal(injectedAction.ok, false);
  assert.equal(injectedAction.errorCode, 'UNSUPPORTED_ACTION');
  assert.deepEqual(injectedAction.rejectedActions, ['drop_database_table']);
});

test('4. Workflow validation: resolves dependencies and deduplicates actions', () => {
  const built = buildWorkflow({
    intent: 'export_failed_report',
    actions: ['export_report', 'export_report', 'group_transactions'],
    filters: { status: 'failed', date: 'today' },
    requiresClarification: false,
    clarificationQuestion: null,
    expectedResult: 'Export failed report',
  });

  assert.equal(built.valid, true);
  assert.equal(built.removedDuplicates, 1);
  assert.equal(built.requiresConfirmation, true);
  assert.deepEqual(built.actionNames, [
    'filter_transactions',
    'group_transactions',
    'calculate_summary',
    'generate_report',
    'export_report',
  ]);
});

test('5. Unauthorized action rejection: Analyst blocked from exporting reports on server', async () => {
  const perm = evaluateWorkflowPermissions('analyst', ['filter_transactions', 'export_report']);
  assert.equal(perm.allowed, false);
  assert.deepEqual(perm.deniedActions, ['export_report']);

  const execRes = await apiJson<{
    workflow: { status: string; permissionDecision: { allowed: boolean } };
  }>('/api/workflows/execute', {
    method: 'POST',
    token: analystToken,
    body: {
      prompt: "Generate a report of today's failed transactions.",
      engineMode: 'deterministic',
    },
  });

  assert.equal(execRes.status, 200);
  assert.equal(execRes.data.workflow.status, 'permission_denied');
  assert.equal(execRes.data.workflow.permissionDecision.allowed, false);

  // Analyst also blocked from Admin /api/users route
  const usersRes = await apiJson<{ error: string }>('/api/users', { token: analystToken });
  assert.equal(usersRes.status, 403);
});

test('6, 7, 8 & 9. Filtering, failure reason grouping, summary math, and DB verification', async () => {
  const output = await executeWorkflowActions({
    actions: ['filter_transactions', 'group_transactions', 'calculate_summary'],
    filters: { status: 'failed', date: 'today' },
    userId: 'usr-analyst-01',
  });

  assert.ok(output.matchedTransactions.length > 0);
  assert.ok(output.matchedTransactions.every((t) => t.status === 'failed'));
  assert.equal(output.summary.mostCommonFailureReason, 'Insufficient Funds');
  assert.ok(output.groupedByFailureReason.length > 0);

  const verification = await verifyWorkflowExecution({
    actions: ['filter_transactions', 'group_transactions', 'calculate_summary'],
    filters: { status: 'failed', date: 'today' },
    output,
  });
  assert.equal(verification.verified, true);
  assert.ok(verification.checks.every((c) => c.passed));
});

test('10. End-to-end execution + CSV report + persistent audit logging', async () => {
  // Manager executes sensitive report workflow with explicit confirmation
  const res = await apiJson<{
    workflow: {
      status: string;
      auditId: string;
      reportId: string | null;
      verificationResult: { verified: boolean };
    };
  }>('/api/workflows/execute', {
    method: 'POST',
    token: managerToken,
    body: {
      prompt: "Generate a report of today's failed transactions.",
      engineMode: 'deterministic',
      confirmedSensitive: true,
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.data.workflow.status, 'completed');
  assert.equal(res.data.workflow.verificationResult.verified, true);
  assert.ok(res.data.workflow.reportId);

  // Verify audit trail captured this exact auditId
  const auditRes = await apiJson<{ auditLogs: Array<{ auditId: string; status: string }> }>(
    '/api/audit',
    { token: adminToken }
  );
  assert.equal(auditRes.status, 200);
  assert.ok(
    auditRes.data.auditLogs.some(
      (log) => log.auditId === res.data.workflow.auditId && log.status === 'completed'
    )
  );
});

test('11. Clarification request for ambiguous natural-language prompt', async () => {
  const res = await apiJson<{
    status: string;
    structuredIntent: { requiresClarification: boolean; clarificationQuestion: string };
  }>('/api/intent/understand', {
    method: 'POST',
    token: analystToken,
    body: {
      prompt: 'Show me the transactions.',
      engineMode: 'deterministic',
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'awaiting_clarification');
  assert.equal(res.data.structuredIntent.requiresClarification, true);
  assert.ok(res.data.structuredIntent.clarificationQuestion.length > 10);
});

test('12. Error recovery: unsupported destructive request blocked and audited', async () => {
  const res = await apiJson<{
    workflow: { status: string; errorDetails: string | null; auditId: string };
  }>('/api/workflows/execute', {
    method: 'POST',
    token: adminToken,
    body: {
      prompt: 'Delete all failed transactions from the database.',
      engineMode: 'deterministic',
    },
  });

  assert.equal(res.status, 200);
  assert.equal(res.data.workflow.status, 'unsupported');
  assert.ok(res.data.workflow.errorDetails);
  assert.ok(res.data.workflow.auditId.startsWith('AUD-'));
});
