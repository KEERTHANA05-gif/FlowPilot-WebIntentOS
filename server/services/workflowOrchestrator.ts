import crypto from 'crypto';
import { db } from '../config/db.ts';
import {
  PipelineStepState,
  SafeUser,
  StructuredIntent,
  WorkflowExecutionRecord,
} from '../models/schemas.ts';
import { generateAuditId, recordAuditEntry } from './auditEngine.ts';
import { executeWorkflowActions, WorkflowExecutionOutput } from './executionEngine.ts';
import { interpretIntent, validateRawIntentPayload } from './intentEngine.ts';
import { evaluateWorkflowPermissions } from './permissionEngine.ts';
import { verifyWorkflowExecution } from './verificationEngine.ts';
import { buildWorkflow } from './workflowBuilder.ts';

function createInitialPipeline(requestText: string): PipelineStepState[] {
  const ts = new Date().toISOString();
  return [
    {
      id: 'user_request',
      label: 'User Request',
      status: 'completed',
      detail: `Received goal: "${requestText}"`,
      timestamp: ts,
    },
    {
      id: 'intent_understanding',
      label: 'Intent Understanding',
      status: 'pending',
      detail: 'Awaiting intent classification',
      timestamp: ts,
    },
    {
      id: 'workflow_generation',
      label: 'Workflow Generation',
      status: 'pending',
      detail: 'Awaiting minimal action sequence construction',
      timestamp: ts,
    },
    {
      id: 'action_validation',
      label: 'Action Validation',
      status: 'pending',
      detail: 'Awaiting allowlist & schema validation',
      timestamp: ts,
    },
    {
      id: 'permission_check',
      label: 'Permission Check',
      status: 'pending',
      detail: 'Awaiting server-side RBAC evaluation',
      timestamp: ts,
    },
    {
      id: 'execution',
      label: 'Execution',
      status: 'pending',
      detail: 'Awaiting live transaction query execution',
      timestamp: ts,
    },
    {
      id: 'state_verification',
      label: 'State Verification',
      status: 'pending',
      detail: 'Awaiting post-execution DB parity check',
      timestamp: ts,
    },
    {
      id: 'result_display',
      label: 'Result Display',
      status: 'pending',
      detail: 'Awaiting verified output payload',
      timestamp: ts,
    },
    {
      id: 'audit_record',
      label: 'Audit Record',
      status: 'pending',
      detail: 'Awaiting persistent audit trail write',
      timestamp: ts,
    },
  ];
}

function updateStep(
  pipeline: PipelineStepState[],
  id: string,
  status: PipelineStepState['status'],
  detail: string
): void {
  const step = pipeline.find((s) => s.id === id);
  if (step) {
    step.status = status;
    step.detail = detail;
    step.timestamp = new Date().toISOString();
  }
}

export interface PlanWorkflowResult {
  ok: boolean;
  status:
    | 'ready'
    | 'awaiting_clarification'
    | 'permission_denied'
    | 'unsupported'
    | 'failed';
  engineUsed: 'ollama' | 'deterministic';
  modelName: string;
  structuredIntent: StructuredIntent | null;
  workflow: ReturnType<typeof buildWorkflow> | null;
  permissionDecision: ReturnType<typeof evaluateWorkflowPermissions> | null;
  pipeline: PipelineStepState[];
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Step 1–5 Preview: Understands intent, generates minimal workflow, validates actions,
 * and checks RBAC permissions WITHOUT executing mutations or reports yet.
 */
export async function planWorkflow(params: {
  prompt: string;
  clarificationAnswer?: string;
  engineMode?: 'ollama' | 'deterministic';
  user: SafeUser;
}): Promise<PlanWorkflowResult> {
  const pipeline = createInitialPipeline(params.prompt);
  const intentOutcome = await interpretIntent({
    prompt: params.prompt,
    clarificationAnswer: params.clarificationAnswer,
    engineMode: params.engineMode,
  });

  if (!intentOutcome.ok || !intentOutcome.structuredIntent) {
    const isUnsupported =
      intentOutcome.errorCode === 'UNSUPPORTED_ACTION' ||
      intentOutcome.errorCode === 'UNSUPPORTED_REQUEST';

    updateStep(
      pipeline,
      'intent_understanding',
      intentOutcome.errorCode === 'OLLAMA_UNAVAILABLE' ||
        intentOutcome.errorCode === 'INVALID_AI_JSON'
        ? 'failed'
        : 'completed',
      intentOutcome.errorMessage || 'Intent parsing failed'
    );

    if (isUnsupported) {
      updateStep(
        pipeline,
        'action_validation',
        'failed',
        intentOutcome.errorMessage || 'Unsupported operation blocked by allowlist'
      );
    }

    return {
      ok: false,
      status: isUnsupported ? 'unsupported' : 'failed',
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intentOutcome.structuredIntent,
      workflow: null,
      permissionDecision: null,
      pipeline,
      errorCode: intentOutcome.errorCode,
      errorMessage: intentOutcome.errorMessage,
    };
  }

  const intent = intentOutcome.structuredIntent;
  updateStep(
    pipeline,
    'intent_understanding',
    intent.requiresClarification ? 'awaiting_clarification' : 'completed',
    intent.requiresClarification
      ? intent.clarificationQuestion || 'Request is ambiguous; clarification required.'
      : `Detected intent "${intent.intent}" via ${intentOutcome.modelName}`
  );

  if (intent.requiresClarification) {
    return {
      ok: true,
      status: 'awaiting_clarification',
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflow: null,
      permissionDecision: null,
      pipeline,
    };
  }

  const built = buildWorkflow(intent);
  updateStep(
    pipeline,
    'workflow_generation',
    built.valid ? 'completed' : 'failed',
    built.valid
      ? `Constructed ${built.actionNames.length}-step workflow: ${built.actionNames.join(' -> ')}`
      : 'Unable to construct a valid executable workflow'
  );

  updateStep(
    pipeline,
    'action_validation',
    built.valid ? 'completed' : 'failed',
    built.validationNotes.join(' ')
  );

  if (!built.valid) {
    return {
      ok: false,
      status: 'unsupported',
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflow: built,
      permissionDecision: null,
      pipeline,
      errorCode: 'INVALID_WORKFLOW',
      errorMessage: built.validationNotes.join(' '),
    };
  }

  const permission = evaluateWorkflowPermissions(params.user.role, built.actionNames);
  updateStep(
    pipeline,
    'permission_check',
    permission.allowed ? 'completed' : 'permission_denied',
    permission.summary
  );

  return {
    ok: permission.allowed,
    status: permission.allowed ? 'ready' : 'permission_denied',
    engineUsed: intentOutcome.engineUsed,
    modelName: intentOutcome.modelName,
    structuredIntent: intent,
    workflow: built,
    permissionDecision: permission,
    pipeline,
    errorCode: permission.allowed ? undefined : 'PERMISSION_DENIED',
    errorMessage: permission.allowed ? undefined : permission.summary,
  };
}

/**
 * Full 9-Stage End-to-End Execution Pipeline:
 * Re-validates intent, workflow, and server-side RBAC permissions, enforces explicit confirmation
 * for sensitive actions, executes against live DB records, verifies state integrity, and writes
 * a permanent audit trail record for EVERY outcome (success, denied, clarification, or failure).
 */
export async function runFullWorkflow(params: {
  prompt: string;
  clarificationAnswer?: string;
  engineMode?: 'ollama' | 'deterministic';
  confirmedSensitive?: boolean;
  precomputedIntent?: StructuredIntent;
  user: SafeUser;
}): Promise<WorkflowExecutionRecord> {
  const startedAt = Date.now();
  const workflowId = `WF-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const auditId = generateAuditId();
  const pipeline = createInitialPipeline(params.prompt);
  const engineMode = params.engineMode || 'ollama';

  // 1. Intent Understanding (re-validate even if precomputedIntent was sent from preview!)
  const intentOutcome = params.precomputedIntent
    ? validateRawIntentPayload(
        JSON.stringify(params.precomputedIntent),
        engineMode,
        engineMode === 'ollama' ? 'qwen2.5:3b' : 'deterministic-intent-parser-v1'
      )
    : await interpretIntent({
        prompt: params.prompt,
        clarificationAnswer: params.clarificationAnswer,
        engineMode,
      });

  if (!intentOutcome.ok || !intentOutcome.structuredIntent) {
    const isUnsupported =
      intentOutcome.errorCode === 'UNSUPPORTED_ACTION' ||
      intentOutcome.errorCode === 'UNSUPPORTED_REQUEST';
    const status = isUnsupported ? 'unsupported' : 'failed';

    updateStep(
      pipeline,
      'intent_understanding',
      isUnsupported ? 'completed' : 'failed',
      intentOutcome.errorMessage || 'Intent understanding failed'
    );
    if (isUnsupported) {
      updateStep(
        pipeline,
        'action_validation',
        'failed',
        intentOutcome.errorMessage || 'Rejected by action allowlist'
      );
    }
    updateStep(pipeline, 'audit_record', 'completed', `Recorded failure audit ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intentOutcome.structuredIntent,
      workflowSteps: [],
      pipeline,
      permissionDecision: null,
      executionResult: null,
      verificationResult: null,
      status,
      errorDetails: intentOutcome.errorMessage || 'Intent interpretation failed',
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };

    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intentOutcome.structuredIntent?.intent || 'interpretation_failed',
      generatedActions: intentOutcome.rejectedActions,
      permissionResult: 'not_evaluated',
      permissionDetails: 'Stopped prior to permission check due to intent/validation error.',
      executionResultSummary: 'No actions executed.',
      verificationStatus: 'skipped',
      verificationDetails: 'Execution did not run.',
      status,
      engineUsed: intentOutcome.engineUsed,
      errorDetails: record.errorDetails,
    });
    return record;
  }

  const intent = intentOutcome.structuredIntent;

  // 2. Clarification Check
  if (intent.requiresClarification) {
    updateStep(
      pipeline,
      'intent_understanding',
      'awaiting_clarification',
      intent.clarificationQuestion || 'Additional clarification needed.'
    );
    updateStep(pipeline, 'audit_record', 'completed', `Recorded clarification audit ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: [],
      pipeline,
      permissionDecision: null,
      executionResult: null,
      verificationResult: null,
      status: 'awaiting_clarification',
      errorDetails: null,
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };

    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: [],
      permissionResult: 'not_evaluated',
      permissionDetails: 'Paused for user clarification on ambiguous request.',
      executionResultSummary: intent.clarificationQuestion || 'Clarification requested.',
      verificationStatus: 'skipped',
      verificationDetails: 'Pending clarification.',
      status: 'awaiting_clarification',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: null,
    });
    return record;
  }

  updateStep(
    pipeline,
    'intent_understanding',
    'completed',
    `Classified intent "${intent.intent}" via ${intentOutcome.modelName}`
  );

  // 3 & 4. Workflow Generation & Action Validation
  const built = buildWorkflow(intent);
  updateStep(
    pipeline,
    'workflow_generation',
    built.valid ? 'completed' : 'failed',
    built.valid
      ? `Minimal ${built.actionNames.length}-step workflow: ${built.actionNames.join(' -> ')}`
      : 'Workflow construction failed'
  );
  updateStep(
    pipeline,
    'action_validation',
    built.valid ? 'completed' : 'failed',
    built.validationNotes.join(' ')
  );

  if (!built.valid) {
    updateStep(pipeline, 'audit_record', 'completed', `Recorded validation audit ${auditId}`);
    const errText = built.validationNotes.join(' ');
    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: [],
      pipeline,
      permissionDecision: null,
      executionResult: null,
      verificationResult: null,
      status: 'unsupported',
      errorDetails: errText,
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };
    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: built.rejectedActions,
      permissionResult: 'not_evaluated',
      permissionDetails: 'Rejected during allowlist validation.',
      executionResultSummary: 'No actions executed.',
      verificationStatus: 'skipped',
      verificationDetails: 'Execution blocked.',
      status: 'unsupported',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: errText,
    });
    return record;
  }

  // 5. Server-Side RBAC Permission Check
  const permission = evaluateWorkflowPermissions(params.user.role, built.actionNames);
  if (!permission.allowed) {
    updateStep(pipeline, 'permission_check', 'permission_denied', permission.summary);
    updateStep(pipeline, 'execution', 'failed', 'Blocked by RBAC permission engine.');
    updateStep(pipeline, 'audit_record', 'completed', `Recorded denied attempt ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: built.actionNames,
      pipeline,
      permissionDecision: permission,
      executionResult: null,
      verificationResult: null,
      status: 'permission_denied',
      errorDetails: permission.summary,
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };

    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: built.actionNames,
      permissionResult: 'denied',
      permissionDetails: permission.summary,
      executionResultSummary: 'Blocked prior to execution due to insufficient role permissions.',
      verificationStatus: 'skipped',
      verificationDetails: 'Skipped because execution was denied.',
      status: 'permission_denied',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: permission.summary,
    });
    return record;
  }

  // Sensitive action confirmation gate
  if (permission.requiresConfirmation && !params.confirmedSensitive) {
    updateStep(
      pipeline,
      'permission_check',
      'awaiting_clarification',
      'Authorized, awaiting explicit user confirmation for sensitive report/export actions.'
    );
    updateStep(pipeline, 'audit_record', 'completed', `Logged confirmation gate ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: built.actionNames,
      pipeline,
      permissionDecision: permission,
      executionResult: null,
      verificationResult: null,
      status: 'awaiting_confirmation',
      errorDetails: null,
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };

    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: built.actionNames,
      permissionResult: 'allowed',
      permissionDetails: 'Awaiting explicit confirmation for sensitive action.',
      executionResultSummary: 'Paused at confirmation gate.',
      verificationStatus: 'skipped',
      verificationDetails: 'Awaiting confirmation.',
      status: 'awaiting_confirmation',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: null,
    });
    return record;
  }

  updateStep(pipeline, 'permission_check', 'completed', permission.summary);

  // 6. Real Backend Execution against Database
  let output: WorkflowExecutionOutput;
  try {
    output = await executeWorkflowActions({
      actions: built.actionNames,
      filters: intent.filters,
      userId: params.user.id,
    });
    updateStep(
      pipeline,
      'execution',
      'completed',
      `Executed ${built.actionNames.length} action(s) across ${output.summary.totalMatched} matched transaction(s).`
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Execution failed unexpectedly';
    updateStep(pipeline, 'execution', 'failed', errMsg);
    updateStep(pipeline, 'audit_record', 'completed', `Recorded execution failure ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: built.actionNames,
      pipeline,
      permissionDecision: permission,
      executionResult: null,
      verificationResult: null,
      status: 'failed',
      errorDetails: errMsg,
      reportId: null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };
    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: built.actionNames,
      permissionResult: 'allowed',
      permissionDetails: permission.summary,
      executionResultSummary: 'Execution threw an error.',
      verificationStatus: 'failed',
      verificationDetails: 'Execution did not complete.',
      status: 'failed',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: errMsg,
    });
    return record;
  }

  // 7. State Verification
  const verification = await verifyWorkflowExecution({
    actions: built.actionNames,
    filters: intent.filters,
    output,
  });

  if (!verification.verified) {
    updateStep(pipeline, 'state_verification', 'failed', verification.summary);
    updateStep(pipeline, 'result_display', 'failed', 'Withheld success state due to verification failure.');
    updateStep(pipeline, 'audit_record', 'completed', `Recorded verification failure ${auditId}`);

    const record: WorkflowExecutionRecord = {
      id: workflowId,
      auditId,
      userId: params.user.id,
      userName: params.user.name,
      userEmail: params.user.email,
      userRole: params.user.role,
      originalRequest: params.prompt,
      engineUsed: intentOutcome.engineUsed,
      modelName: intentOutcome.modelName,
      structuredIntent: intent,
      workflowSteps: built.actionNames,
      pipeline,
      permissionDecision: permission,
      executionResult: output as unknown as Record<string, unknown>,
      verificationResult: verification,
      status: 'failed',
      errorDetails: verification.summary,
      reportId: output.report?.id ?? null,
      createdAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
    };
    await db.saveWorkflow(record);
    await recordAuditEntry({
      auditId,
      workflowId,
      user: params.user,
      originalRequest: params.prompt,
      interpretedIntent: intent.intent,
      generatedActions: built.actionNames,
      permissionResult: 'allowed',
      permissionDetails: permission.summary,
      executionResultSummary: `Matched ${output.summary.totalMatched} records, but verification failed.`,
      verificationStatus: 'failed',
      verificationDetails: verification.summary,
      status: 'failed',
      engineUsed: intentOutcome.engineUsed,
      errorDetails: verification.summary,
    });
    return record;
  }

  // 8 & 9. Result Display & Persistent Audit Trail
  updateStep(pipeline, 'state_verification', 'completed', verification.summary);
  const topReasonNote = output.summary.mostCommonFailureReason
    ? ` Top failure reason: ${output.summary.mostCommonFailureReason} (${output.summary.mostCommonFailureCount}).`
    : '';
  const resultSummaryText = `Matched ${output.summary.totalMatched} transaction(s) totaling $${output.summary.totalAmount.toFixed(2)}.${topReasonNote}`;
  updateStep(pipeline, 'result_display', 'completed', resultSummaryText);
  updateStep(pipeline, 'audit_record', 'completed', `Persisted immutable audit log ${auditId}`);

  const record: WorkflowExecutionRecord = {
    id: workflowId,
    auditId,
    userId: params.user.id,
    userName: params.user.name,
    userEmail: params.user.email,
    userRole: params.user.role,
    originalRequest: params.prompt,
    engineUsed: intentOutcome.engineUsed,
    modelName: intentOutcome.modelName,
    structuredIntent: intent,
    workflowSteps: built.actionNames,
    pipeline,
    permissionDecision: permission,
    executionResult: output as unknown as Record<string, unknown>,
    verificationResult: verification,
    status: 'completed',
    errorDetails: null,
    reportId: output.report?.id ?? null,
    createdAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
  };

  await db.saveWorkflow(record);
  await recordAuditEntry({
    auditId,
    workflowId,
    user: params.user,
    originalRequest: params.prompt,
    interpretedIntent: intent.intent,
    generatedActions: built.actionNames,
    permissionResult: 'allowed',
    permissionDetails: permission.summary,
    executionResultSummary: resultSummaryText,
    verificationStatus: 'verified',
    verificationDetails: verification.summary,
    status: 'completed',
    engineUsed: intentOutcome.engineUsed,
    errorDetails: null,
  });

  return record;
}
