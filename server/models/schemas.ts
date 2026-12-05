import mongoose, { Schema } from 'mongoose';

export type UserRole = 'admin' | 'manager' | 'analyst';

export type TransactionStatus = 'successful' | 'failed' | 'pending';

export type PaymentMethod =
  | 'Credit Card'
  | 'Debit Card'
  | 'UPI'
  | 'Bank Transfer'
  | 'Digital Wallet';

export type AllowedAction =
  | 'filter_transactions'
  | 'group_transactions'
  | 'calculate_summary'
  | 'generate_report'
  | 'compare_transactions'
  | 'search_transactions'
  | 'export_report';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  department: string;
  createdAt: string;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  transactionId: string;
  customerReference: string;
  customerName: string;
  merchantCategory: string;
  amount: number;
  currency: string;
  transactionDate: string; // ISO string
  status: TransactionStatus;
  paymentMethod: PaymentMethod;
  failureReason: string | null;
  gatewayCode: string;
}

export interface StructuredIntent {
  intent: string;
  actions: AllowedAction[];
  filters: {
    status?: TransactionStatus | 'all';
    date?: string; // 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'YYYY-MM-DD' | 'all'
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

export interface VerificationCheck {
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

export interface VerificationResult {
  verified: boolean;
  checkedAt: string;
  summary: string;
  checks: VerificationCheck[];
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

export interface GeneratedReportRecord {
  id: string;
  filename: string;
  createdBy: string;
  createdAt: string;
  rowCount: number;
  csvContent: string;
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
  executionResult: Record<string, unknown> | null;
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
  status:
    | 'completed'
    | 'failed'
    | 'permission_denied'
    | 'awaiting_clarification'
    | 'awaiting_confirmation'
    | 'unsupported';
  engineUsed: 'ollama' | 'deterministic';
  errorDetails: string | null;
  timestamp: string;
}

// Mongoose Schemas for MongoDB Community Edition
const userSchema = new Schema<UserRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'manager', 'analyst'], required: true, default: 'analyst' },
    department: { type: String, default: 'Payments Operations' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const transactionSchema = new Schema<TransactionRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    transactionId: { type: String, required: true, unique: true, index: true },
    customerReference: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    merchantCategory: { type: String, required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'USD' },
    transactionDate: { type: String, required: true, index: true },
    status: { type: String, enum: ['successful', 'failed', 'pending'], required: true, index: true },
    paymentMethod: { type: String, required: true, index: true },
    failureReason: { type: String, default: null, index: true },
    gatewayCode: { type: String, required: true },
  },
  { versionKey: false }
);

const workflowExecutionSchema = new Schema<WorkflowExecutionRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    auditId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    userEmail: { type: String, required: true },
    userRole: { type: String, enum: ['admin', 'manager', 'analyst'], required: true },
    originalRequest: { type: String, required: true },
    engineUsed: { type: String, enum: ['ollama', 'deterministic'], required: true },
    modelName: { type: String, required: true },
    structuredIntent: { type: Schema.Types.Mixed, default: null },
    workflowSteps: { type: [String], default: [] },
    pipeline: { type: Schema.Types.Mixed, default: [] },
    permissionDecision: { type: Schema.Types.Mixed, default: null },
    executionResult: { type: Schema.Types.Mixed, default: null },
    verificationResult: { type: Schema.Types.Mixed, default: null },
    status: { type: String, required: true, index: true },
    errorDetails: { type: String, default: null },
    reportId: { type: String, default: null },
    createdAt: { type: String, required: true, index: true },
    durationMs: { type: Number, default: 0 },
  },
  { versionKey: false }
);

const auditLogSchema = new Schema<AuditLogRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    auditId: { type: String, required: true, unique: true, index: true },
    workflowId: { type: String, default: null },
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    userEmail: { type: String, required: true },
    userRole: { type: String, enum: ['admin', 'manager', 'analyst'], required: true },
    originalRequest: { type: String, required: true },
    interpretedIntent: { type: String, required: true },
    generatedActions: { type: [String], default: [] },
    permissionResult: { type: String, enum: ['allowed', 'denied', 'not_evaluated'], required: true },
    permissionDetails: { type: String, required: true },
    executionResultSummary: { type: String, required: true },
    verificationStatus: { type: String, enum: ['verified', 'failed', 'skipped'], required: true },
    verificationDetails: { type: String, required: true },
    status: { type: String, required: true, index: true },
    engineUsed: { type: String, enum: ['ollama', 'deterministic'], required: true },
    errorDetails: { type: String, default: null },
    timestamp: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

const reportSchema = new Schema<GeneratedReportRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    filename: { type: String, required: true },
    createdBy: { type: String, required: true },
    createdAt: { type: String, required: true },
    rowCount: { type: Number, required: true },
    csvContent: { type: String, required: true },
  },
  { versionKey: false }
);

export const UserModel =
  mongoose.models.User || mongoose.model<UserRecord>('User', userSchema);
export const TransactionModel =
  mongoose.models.Transaction ||
  mongoose.model<TransactionRecord>('Transaction', transactionSchema);
export const WorkflowExecutionModel =
  mongoose.models.WorkflowExecution ||
  mongoose.model<WorkflowExecutionRecord>('WorkflowExecution', workflowExecutionSchema);
export const AuditLogModel =
  mongoose.models.AuditLog || mongoose.model<AuditLogRecord>('AuditLog', auditLogSchema);
export const ReportModel =
  mongoose.models.Report || mongoose.model<GeneratedReportRecord>('Report', reportSchema);

export function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    createdAt: user.createdAt,
  };
}
