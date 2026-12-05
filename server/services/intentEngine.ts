import { z } from 'zod';
import { env } from '../config/env.ts';
import { AllowedAction, StructuredIntent } from '../models/schemas.ts';

export const ALLOWED_ACTIONS: readonly AllowedAction[] = [
  'filter_transactions',
  'group_transactions',
  'calculate_summary',
  'generate_report',
  'compare_transactions',
  'search_transactions',
  'export_report',
] as const;

export const ALLOWED_ACTION_SET = new Set<string>(ALLOWED_ACTIONS);

export const StructuredIntentSchema = z.object({
  intent: z.string().min(2).max(100),
  actions: z.array(z.string()).max(10),
  filters: z
    .object({
      status: z.enum(['successful', 'failed', 'pending', 'all']).optional(),
      date: z.string().max(40).optional(),
      paymentMethod: z.string().max(50).optional(),
      searchQuery: z.string().max(120).optional(),
      minAmount: z.number().nonnegative().optional(),
      maxAmount: z.number().nonnegative().optional(),
      failureReason: z.string().max(80).optional(),
    })
    .default({}),
  requiresClarification: z.boolean(),
  clarificationQuestion: z.string().nullable(),
  clarificationOptions: z.array(z.string()).optional(),
  expectedResult: z.string().min(2).max(300),
  unsupportedReason: z.string().nullable().optional(),
});

export interface IntentInterpretationOutcome {
  ok: boolean;
  engineUsed: 'ollama' | 'deterministic';
  modelName: string;
  structuredIntent: StructuredIntent | null;
  rejectedActions: string[];
  errorCode?:
    | 'OLLAMA_UNAVAILABLE'
    | 'INVALID_AI_JSON'
    | 'UNSUPPORTED_ACTION'
    | 'UNSUPPORTED_REQUEST';
  errorMessage?: string;
  rawModelOutput?: string;
}

const SYSTEM_PROMPT = `You are FlowPilot WebIntentOS, a strict structured-intent compiler for a financial transaction management platform.
Convert the user's natural-language goal into a SINGLE valid JSON object. Do NOT output markdown fences, explanations, or prose.

Allowed actions (ONLY choose from this exact list):
- "filter_transactions"
- "group_transactions"
- "calculate_summary"
- "generate_report"
- "compare_transactions"
- "search_transactions"
- "export_report"

Rules:
1. Never invent actions outside the allowed list. Never generate SQL, JavaScript, or shell commands.
2. If the user asks to delete data, modify balances, refund money, drop tables, or perform anything outside transaction analysis/reporting, set intent to "unsupported_operation", actions to [], requiresClarification to false, and explain in "unsupportedReason".
3. If the request is ambiguous (e.g. "Show me the transactions" without status or timeframe, or "Generate a report" without specifying which period/scope), set requiresClarification: true, provide a concise "clarificationQuestion", and provide 2-4 helpful "clarificationOptions".
4. Extract date filters accurately: "today", "yesterday", "last_7_days", "last_30_days", "all", or "YYYY-MM-DD".
5. Extract status accurately: "failed", "successful", "pending", or "all".

Exact JSON schema:
{
  "intent": "snake_case_intent_name",
  "actions": ["filter_transactions", "group_transactions", "calculate_summary"],
  "filters": {
    "status": "failed",
    "date": "today"
  },
  "requiresClarification": false,
  "clarificationQuestion": null,
  "clarificationOptions": [],
  "expectedResult": "Concise description of expected result",
  "unsupportedReason": null
}`;

/**
 * Probes the local Ollama server to report real availability.
 */
export async function checkOllamaHealth(): Promise<{
  available: boolean;
  url: string;
  model: string;
  modelInstalled: boolean;
  error: string | null;
}> {
  const baseUrl = env.ollamaUrl.replace(/\/api\/chat\/?$/, '');
  const tagsUrl = `${baseUrl}/api/tags`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);

  try {
    const res = await fetch(tagsUrl, { method: 'GET', signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) {
      return {
        available: false,
        url: env.ollamaUrl,
        model: env.ollamaModel,
        modelInstalled: false,
        error: `Ollama responded with HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = Array.isArray(data.models) ? data.models : [];
    const modelInstalled = models.some(
      (m) => typeof m.name === 'string' && m.name.startsWith(env.ollamaModel.split(':')[0])
    );
    return {
      available: true,
      url: env.ollamaUrl,
      model: env.ollamaModel,
      modelInstalled,
      error: modelInstalled
        ? null
        : `Ollama is running, but model "${env.ollamaModel}" is not pulled yet. Run: ollama pull ${env.ollamaModel}`,
    };
  } catch (err) {
    clearTimeout(timeout);
    return {
      available: false,
      url: env.ollamaUrl,
      model: env.ollamaModel,
      modelInstalled: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection to local Ollama timed out (http://127.0.0.1:11434)'
          : 'Local Ollama engine is unreachable at http://127.0.0.1:11434',
    };
  }
}

/**
 * Validates raw JSON output from AI against Zod + strict Action Allowlist.
 * Exported directly so automated tests can verify invalid/malicious AI payloads are rejected.
 */
export function validateRawIntentPayload(
  rawText: string,
  engineUsed: 'ollama' | 'deterministic',
  modelName: string
): IntentInterpretationOutcome {
  // Strip accidental markdown code fences if a small model emits them
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      engineUsed,
      modelName,
      structuredIntent: null,
      rejectedActions: [],
      errorCode: 'INVALID_AI_JSON',
      errorMessage: 'AI engine returned malformed JSON that failed structured parsing.',
      rawModelOutput: rawText.slice(0, 500),
    };
  }

  const zodResult = StructuredIntentSchema.safeParse(parsedJson);
  if (!zodResult.success) {
    return {
      ok: false,
      engineUsed,
      modelName,
      structuredIntent: null,
      rejectedActions: [],
      errorCode: 'INVALID_AI_JSON',
      errorMessage: `AI structured intent failed schema validation: ${zodResult.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}`,
      rawModelOutput: rawText.slice(0, 500),
    };
  }

  const data = zodResult.data;

  // Reject any action outside the strict allowlist (critical security control)
  const rejectedActions = data.actions.filter((a) => !ALLOWED_ACTION_SET.has(a));
  if (rejectedActions.length > 0) {
    return {
      ok: false,
      engineUsed,
      modelName,
      structuredIntent: null,
      rejectedActions,
      errorCode: 'UNSUPPORTED_ACTION',
      errorMessage: `Rejected unsupported or unsafe AI-generated actions: ${rejectedActions.join(', ')}. Allowed actions: ${ALLOWED_ACTIONS.join(', ')}.`,
      rawModelOutput: rawText.slice(0, 500),
    };
  }

  if (data.intent === 'unsupported_operation' || data.unsupportedReason) {
    return {
      ok: false,
      engineUsed,
      modelName,
      structuredIntent: {
        ...data,
        actions: [],
      },
      rejectedActions: [],
      errorCode: 'UNSUPPORTED_REQUEST',
      errorMessage:
        data.unsupportedReason ||
        `Requested operation is not supported. Supported operations: ${ALLOWED_ACTIONS.join(', ')}.`,
    };
  }

  return {
    ok: true,
    engineUsed,
    modelName,
    structuredIntent: {
      ...data,
      actions: data.actions as AllowedAction[],
    },
    rejectedActions: [],
  };
}

/**
 * Deterministic rule-based intent parser ONLY invoked when the user explicitly selects
 * offline/deterministic parser mode (e.g., when local Ollama is unavailable in cloud preview).
 * Never pretends to be Ollama.
 */
export function parseIntentDeterministically(
  userPrompt: string,
  clarificationAnswer?: string
): IntentInterpretationOutcome {
  const combined = clarificationAnswer
    ? `${userPrompt.trim()} (${clarificationAnswer.trim()})`
    : userPrompt.trim();
  const lower = combined.toLowerCase();

  // 1. Check destructive / unsupported commands first
  const unsupportedPatterns = [
    /\b(delete|drop|truncate|wipe|erase|remove)\b.*\b(transaction|database|table|user|audit|log|record)/i,
    /\b(refund|transfer|send money|wire|charge card|hack|sql|eval|exec)\b/i,
    /\b(weather|joke|poem|recipe|translate|write an essay)\b/i,
  ];
  if (unsupportedPatterns.some((rx) => rx.test(lower))) {
    return validateRawIntentPayload(
      JSON.stringify({
        intent: 'unsupported_operation',
        actions: [],
        filters: {},
        requiresClarification: false,
        clarificationQuestion: null,
        expectedResult: 'Operation rejected by WebIntentOS action policy',
        unsupportedReason:
          'FlowPilot only supports read-only transaction analysis, filtering, grouping, comparison, summary calculation, and CSV report export. Destructive mutations, refunds, or arbitrary code execution are prohibited.',
      }),
      'deterministic',
      'deterministic-intent-parser-v1'
    );
  }

  // Extract date filter
  let date: string | undefined;
  if (/\btoday'?s?\b/i.test(lower)) date = 'today';
  else if (/\byesterday'?s?\b/i.test(lower)) date = 'yesterday';
  else if (/\b(last\s*7\s*days|past\s*week|this\s*week|weekly)\b/i.test(lower))
    date = 'last_7_days';
  else if (/\b(last\s*30\s*days|last\s*month|past\s*month|monthly)\b/i.test(lower))
    date = 'last_30_days';
  else if (/\b(all\s*time|all\s*dates|overall|entire|every)\b/i.test(lower)) date = 'all';
  else {
    const isoMatch = lower.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch) date = isoMatch[1];
  }

  // Extract status filter
  let status: 'successful' | 'failed' | 'pending' | 'all' | undefined;
  const mentionsFailed = /\b(fail|failed|failing|failure|declined|rejected|error)\b/i.test(lower);
  const mentionsSuccess = /\b(success|successful|succeeded|approved|completed)\b/i.test(lower);
  const mentionsPending = /\b(pending|settling|in progress|unsettled)\b/i.test(lower);

  if (mentionsFailed && mentionsSuccess) status = 'all';
  else if (mentionsFailed) status = 'failed';
  else if (mentionsSuccess) status = 'successful';
  else if (mentionsPending) status = 'pending';
  else if (/\ball\s+transactions\b/i.test(lower)) status = 'all';

  // Extract payment method
  let paymentMethod: string | undefined;
  if (/\bcredit\s*card\b/i.test(lower)) paymentMethod = 'Credit Card';
  else if (/\bdebit\s*card\b/i.test(lower)) paymentMethod = 'Debit Card';
  else if (/\bupi\b/i.test(lower)) paymentMethod = 'UPI';
  else if (/\bbank\s*transfer\b/i.test(lower)) paymentMethod = 'Bank Transfer';
  else if (/\bdigital\s*wallet|wallet\b/i.test(lower)) paymentMethod = 'Digital Wallet';

  // Extract search query (TXN ID or CUST ref or named search)
  let searchQuery: string | undefined;
  const txnMatch = combined.match(/\b(TXN-\d{4}-\d+)\b/i);
  const custMatch = combined.match(/\b(CUST-\d+)\b/i);
  if (txnMatch) searchQuery = txnMatch[1].toUpperCase();
  else if (custMatch) searchQuery = custMatch[1].toUpperCase();
  else {
    const searchFor = combined.match(/(?:search|find|lookup|for)\s+(?:customer\s+)?["']([^"']+)["']/i);
    if (searchFor) searchQuery = searchFor[1];
  }

  // Extract amount thresholds
  let minAmount: number | undefined;
  const overMatch = lower.match(/(?:over|above|greater than|more than|>)\s*\$?(\d+(?:\.\d+)?)/i);
  if (overMatch) minAmount = Number(overMatch[1]);

  // 2. Ambiguity / Clarification checks
  const wantsReport = /\b(report|export|csv|download)\b/i.test(lower);
  const wantsCompare = /\b(compare|versus|vs\.?|comparison|difference between)\b/i.test(lower);
  const wantsGroupReason =
    /\b(most common|top|frequent|group|breakdown|distribution|why|reason|causes?)\b/i.test(lower);
  const wantsSummary =
    /\b(summary|summarize|total|count|rate|average|statistics|stats|identify|calculate)\b/i.test(
      lower
    );

  // Ambiguous: "Show me the transactions" / "List transactions" with no status, no date, no search, no method
  if (
    !clarificationAnswer &&
    !status &&
    !date &&
    !paymentMethod &&
    !searchQuery &&
    !minAmount &&
    !wantsCompare &&
    !wantsGroupReason &&
    !wantsReport &&
    /\b(transaction|transactions|payments|records)\b/i.test(lower)
  ) {
    return validateRawIntentPayload(
      JSON.stringify({
        intent: 'clarify_transaction_scope',
        actions: [],
        filters: {},
        requiresClarification: true,
        clarificationQuestion:
          'Would you like to view all transactions, or narrow down to failed, successful, or today’s transactions?',
        clarificationOptions: [
          'Only failed transactions from today',
          'All failed transactions',
          'All transactions from the last 7 days',
          'Only pending transactions',
        ],
        expectedResult: 'Clarify transaction filter scope before executing workflow',
        unsupportedReason: null,
      }),
      'deterministic',
      'deterministic-intent-parser-v1'
    );
  }

  // Ambiguous: "Generate a report" with no timeframe or status specified
  if (!clarificationAnswer && wantsReport && !date && !status) {
    return validateRawIntentPayload(
      JSON.stringify({
        intent: 'clarify_report_period',
        actions: [],
        filters: {},
        requiresClarification: true,
        clarificationQuestion:
          'Which time period and transaction status should be included in the report?',
        clarificationOptions: [
          "Today's failed transactions",
          'Last 7 days — all transactions',
          'Last 30 days — failed transactions',
          'All-time summary report',
        ],
        expectedResult: 'Clarify report period and filter criteria before generating CSV export',
        unsupportedReason: null,
      }),
      'deterministic',
      'deterministic-intent-parser-v1'
    );
  }

  // 3. Construct minimal accurate action list
  const actions: AllowedAction[] = [];
  let intent = 'analyze_transactions';
  let expectedResult = 'Display filtered transactions and calculated metrics';

  if (searchQuery) {
    actions.push('search_transactions');
    intent = 'search_transaction_records';
    expectedResult = `Locate transaction records matching "${searchQuery}"`;
  }

  if (wantsCompare) {
    actions.push('filter_transactions', 'compare_transactions', 'calculate_summary');
    intent = 'compare_transaction_outcomes';
    expectedResult = 'Compare successful, failed, and pending transaction counts and volumes';
  } else if (wantsReport) {
    actions.push('filter_transactions', 'calculate_summary', 'generate_report', 'export_report');
    if (wantsGroupReason || status === 'failed') {
      actions.splice(1, 0, 'group_transactions');
    }
    intent = 'generate_transaction_report';
    expectedResult = 'Filter matching transactions, compute summary metrics, and generate a downloadable CSV report';
  } else if (wantsGroupReason) {
    if (!status && /\bfail|reason|why\b/i.test(lower)) {
      status = 'failed';
    }
    actions.push('filter_transactions', 'group_transactions', 'calculate_summary');
    intent =
      status === 'failed' ? 'view_failed_transactions' : 'group_transaction_records';
    expectedResult =
      status === 'failed'
        ? 'Display failed transactions and identify the most common failure reason'
        : 'Group matching transactions and calculate distribution summary';
  } else if (status || date || paymentMethod || minAmount !== undefined) {
    actions.push('filter_transactions');
    if (wantsSummary || status === 'failed') {
      actions.push('calculate_summary');
    }
    intent =
      status === 'failed'
        ? 'view_failed_transactions'
        : status === 'successful'
          ? 'view_successful_transactions'
          : 'filter_transaction_records';
    expectedResult = `Display ${status || 'matching'} transactions${date ? ` for ${date}` : ''}`;
  } else if (wantsSummary) {
    actions.push('filter_transactions', 'calculate_summary');
    intent = 'calculate_transaction_summary';
    expectedResult = 'Compute total volume, success rate, and failure summary across records';
  } else {
    return validateRawIntentPayload(
      JSON.stringify({
        intent: 'unsupported_operation',
        actions: [],
        filters: {},
        requiresClarification: false,
        clarificationQuestion: null,
        expectedResult: 'Unable to map request to supported transaction workflow actions',
        unsupportedReason:
          'This request does not map to a supported transaction operation. Supported capabilities: filter, search, group failure reasons, compare outcomes, calculate summaries, and generate/export CSV reports.',
      }),
      'deterministic',
      'deterministic-intent-parser-v1'
    );
  }

  const filters: StructuredIntent['filters'] = {};
  if (status) filters.status = status;
  if (date) filters.date = date;
  if (paymentMethod) filters.paymentMethod = paymentMethod;
  if (searchQuery) filters.searchQuery = searchQuery;
  if (minAmount !== undefined) filters.minAmount = minAmount;

  return validateRawIntentPayload(
    JSON.stringify({
      intent,
      actions,
      filters,
      requiresClarification: false,
      clarificationQuestion: null,
      clarificationOptions: [],
      expectedResult,
      unsupportedReason: null,
    }),
    'deterministic',
    'deterministic-intent-parser-v1'
  );
}

/**
 * Primary Intent Interpretation entry point.
 * Calls local Ollama (qwen2.5:3b) via backend HTTP by default.
 * If Ollama is unavailable, returns a clear honest error (never falsely claims AI succeeded).
 * Only uses the deterministic parser when caller explicitly sets engineMode = 'deterministic'.
 */
export async function interpretIntent(params: {
  prompt: string;
  clarificationAnswer?: string;
  engineMode?: 'ollama' | 'deterministic';
}): Promise<IntentInterpretationOutcome> {
  const engineMode = params.engineMode || 'ollama';

  if (engineMode === 'deterministic') {
    return parseIntentDeterministically(params.prompt, params.clarificationAnswer);
  }

  const userMessage = params.clarificationAnswer
    ? `Original user goal: ${params.prompt}\nUser clarification: ${params.clarificationAnswer}`
    : params.prompt;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.ollamaTimeoutMs);

  try {
    const response = await fetch(env.ollamaUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: env.ollamaModel,
        stream: false,
        format: 'json',
        options: { temperature: 0.1 },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userMessage },
        ],
      }),
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        engineUsed: 'ollama',
        modelName: env.ollamaModel,
        structuredIntent: null,
        rejectedActions: [],
        errorCode: 'OLLAMA_UNAVAILABLE',
        errorMessage: `Local Ollama AI returned HTTP ${response.status}. ${errText || `Ensure "${env.ollamaModel}" is installed via "ollama pull ${env.ollamaModel}".`}`,
      };
    }

    const payload = (await response.json()) as {
      message?: { content?: string };
      response?: string;
    };
    const rawContent = payload.message?.content ?? payload.response ?? '';
    if (!rawContent) {
      return {
        ok: false,
        engineUsed: 'ollama',
        modelName: env.ollamaModel,
        structuredIntent: null,
        rejectedActions: [],
        errorCode: 'INVALID_AI_JSON',
        errorMessage: 'Ollama returned an empty response body.',
      };
    }

    return validateRawIntentPayload(rawContent, 'ollama', env.ollamaModel);
  } catch (err) {
    clearTimeout(timeout);
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      engineUsed: 'ollama',
      modelName: env.ollamaModel,
      structuredIntent: null,
      rejectedActions: [],
      errorCode: 'OLLAMA_UNAVAILABLE',
      errorMessage: isTimeout
        ? `Ollama request timed out after ${env.ollamaTimeoutMs}ms at ${env.ollamaUrl}. Verify "ollama serve" is running.`
        : `Local Ollama AI engine is not reachable at ${env.ollamaUrl}. Start Ollama locally ("ollama serve" & "ollama pull ${env.ollamaModel}"), or explicitly switch to Deterministic Local Parser mode to test the workflow pipeline offline.`,
    };
  }
}
