import crypto from 'crypto';
import { db } from '../config/db.ts';
import { AuditLogRecord, SafeUser } from '../models/schemas.ts';

export function generateAuditId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AUD-${datePart}-${randPart}`;
}

export async function recordAuditEntry(params: {
  auditId?: string;
  workflowId: string | null;
  user: SafeUser;
  originalRequest: string;
  interpretedIntent: string;
  generatedActions: string[];
  permissionResult: 'allowed' | 'denied' | 'not_evaluated';
  permissionDetails: string;
  executionResultSummary: string;
  verificationStatus: 'verified' | 'failed' | 'skipped';
  verificationDetails: string;
  status: AuditLogRecord['status'];
  engineUsed: 'ollama' | 'deterministic';
  errorDetails: string | null;
}): Promise<AuditLogRecord> {
  const auditId = params.auditId || generateAuditId();
  const entry: AuditLogRecord = {
    id: `log-${crypto.randomUUID()}`,
    auditId,
    workflowId: params.workflowId,
    userId: params.user.id,
    userName: params.user.name,
    userEmail: params.user.email,
    userRole: params.user.role,
    originalRequest: params.originalRequest,
    interpretedIntent: params.interpretedIntent,
    generatedActions: params.generatedActions,
    permissionResult: params.permissionResult,
    permissionDetails: params.permissionDetails,
    executionResultSummary: params.executionResultSummary,
    verificationStatus: params.verificationStatus,
    verificationDetails: params.verificationDetails,
    status: params.status,
    engineUsed: params.engineUsed,
    errorDetails: params.errorDetails,
    timestamp: new Date().toISOString(),
  };

  return db.saveAuditLog(entry);
}
