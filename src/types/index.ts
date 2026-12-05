export type UserRole = 'admin' | 'manager' | 'analyst';

export type TransactionStatus = 'successful' | 'failed' | 'pending';

export type AllowedAction =
  | 'filter_transactions'
  | 'group_transactions'
  | 'calculate_summary'
  | 'generate_report'
  | 'compare_transactions'
  | 'search_transactions'
  | 'export_report';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  createdAt: string;
}

export interface SystemHealth {
  backend: {
    status: 'connected' | 'unreachable';
    uptimeSeconds: number;
    timestamp: string;
  };
  database: {
    mode: 'mongodb' | 'local_json';
    mongodbConnected: boolean;
    mongodbUri: string;
    persistenceLabel: string;
    lastError: string | null;
  };
  aiEngine: {
    available: boolean;
    url: string;
    model: string;
    modelInstalled: boolean;
    error: string | null;
  };
}

export interface TransactionRecord {
  id: string;
  transactionId: string;
  customerReference: string;
  customerName: string;
  merchantCategory: string;
  amount: number;
  currency: string;
  transactionDate: string;
  status: TransactionStatus;
  paymentMethod: string;
  failureReason: string | null;
  gatewayCode: string;
}

export interface StructuredIntent {
  intent: string;
  actions: AllowedAction[];
  filters: {
    status?: TransactionStatus | 'all';
    date?: string;
    paymentMethod?: string;
    searchQuery?: string;
    minAmount?: number;
    maxAmount?: number;
    failureReason?: string;
  };
  requiresClarification: boolean;
  clarificationQuestion: string | null;
  clarificationOptions?: string[];
  expectedResult: string;
  unsupportedReason?: string | null;
}

export interface PipelineStepState {
  id: string;
  label: string;
  status:
    | 'pending'
    | 'processing'
    | 'completed'
    | 'failed'
    | 'permission_denied'
    | 'awaiting_clarification';
  detail: string;
  timestamp: string;
}

export interface WorkflowStepDef {
  action: AllowedAction;
  label: string;
  description: string;
  sensitive: boolean;
  dependencies: AllowedAction[];
}

export interface BuiltWorkflow {
  valid: boolean;
  steps: WorkflowStepDef[];
  actionNames: AllowedAction[];
  addedDependencies: AllowedAction[];
  removedDuplicates: number;
  rejectedActions: string[];
  requiresConfirmation: boolean;
  validationNotes: string[];
}

export interface PermissionDecision {
  allowed: boolean;
  role: UserRole;
  checkedActions: Array<{
    action: AllowedAction;
    allowed: boolean;
    requiresConfirmation: boolean;
    reason: string;
  }>;
  deniedActions: AllowedAction[];
  requiresConfirmation: boolean;
  summary: string;
}

export interface VerificationResult {
  verified: boolean;
  checkedAt: string;
  summary: string;
  checks: Array<{
    name: string;
    passed: boolean;
    expected: string;
    actual: string;
  }>;
}

export interface WorkflowExecutionOutput {
  appliedFilters: StructuredIntent['filters'];
  matchedTransactions: TransactionRecord[];
  groupedByFailureReason: Array<{
    reason: string;
    count: number;
    percentage: number;
    totalAmount: number;
  }>;
  summary: {
    totalMatched: number;
    successfulCount: number;
    failedCount: number;
    pendingCount: number;
    totalAmount: number;
    averageAmount: number;
    failureRatePercent: number;
    mostCommonFailureReason: string | null;
    mostCommonFailureCount: number;
  };
  comparison: {
    successful: { count: number; totalAmount: number; sharePercent: number };
    failed: { count: number; totalAmount: number; sharePercent: number };
    pending: { count: number; totalAmount: number; sharePercent: number };
  } | null;
  report: {
    id: string;
    filename: string;
    rowCount: number;
    generatedAt: string;
    downloadUrl: string;
  } | null;
  stepTrace: Array<{
    action: AllowedAction;
    recordsProcessed: number;
    outcome: string;
  }>;
}

export interface WorkflowPlanResponse {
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
  workflow: BuiltWorkflow | null;
  permissionDecision: PermissionDecision | null;
  pipeline: PipelineStepState[];
  errorCode?: string;
  errorMessage?: string;
}

export interface WorkflowExecutionRecord {
  id: string;
  auditId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  originalRequest: string;
  engineUsed: 'ollama' | 'deterministic';
  modelName: string;
  structuredIntent: StructuredIntent | null;
  workflowSteps: AllowedAction[];
  pipeline: PipelineStepState[];
  permissionDecision: PermissionDecision | null;
  executionResult: WorkflowExecutionOutput | null;
  verificationResult: VerificationResult | null;
  status:
    | 'completed'
    | 'failed'
    | 'permission_denied'
    | 'awaiting_clarification'
    | 'awaiting_confirmation'
    | 'unsupported';
  errorDetails: string | null;
  reportId: string | null;
  createdAt: string;
  durationMs: number;
}

export interface AuditLogRecord {
  id: string;
  auditId: string;
  workflowId: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  originalRequest: string;
  interpretedIntent: string;
  generatedActions: string[];
  permissionResult: 'allowed' | 'denied' | 'not_evaluated';
  permissionDetails: string;
  executionResultSummary: string;
  verificationStatus: 'verified' | 'failed' | 'skipped';
  verificationDetails: string;
  status: WorkflowExecutionRecord['status'];
  engineUsed: 'ollama' | 'deterministic';
  errorDetails: string | null;
  timestamp: string;
}

export interface TransactionSummary {
  totalTransactions: number;
  successfulTransactions: number;
  failedTransactions: number;
  pendingTransactions: number;
  totalVolume: number;
  failedVolume: number;
  failureRate: number;
  workflowsExecuted: number;
  todayCount: number;
  todayFailedCount: number;
  mostCommonFailureReason: string | null;
  mostCommonFailureCount: number;
}

export interface TransactionAnalytics {
  totals: {
    totalTransactions: number;
    successful: number;
    failed: number;
    pending: number;
    failureRate: number;
    totalAmount: number;
    successfulAmount: number;
    failedAmount: number;
    averageAmount: number;
    mostCommonFailureReason: string | null;
    mostCommonFailureCount: number;
  };
  statusBreakdown: Array<{ name: string; count: number; amount: number }>;
  failureReasonDistribution: Array<{
    reason: string;
    count: number;
    amount: number;
    share: number;
  }>;
  dailyTrends: Array<{
    date: string;
    successful: number;
    failed: number;
    pending: number;
    volume: number;
  }>;
  paymentMethodBreakdown: Array<{
    method: string;
    total: number;
    failed: number;
    amount: number;
  }>;
}

export interface RolePolicy {
  role: UserRole;
  displayName: string;
  description: string;
  allowedActions: AllowedAction[];
  capabilities: {
    manageUsers: boolean;
    viewAllAuditLogs: boolean;
    managePermissions: boolean;
    viewAnalytics: boolean;
    generateReports: boolean;
    exportCsv: boolean;
  };
}
