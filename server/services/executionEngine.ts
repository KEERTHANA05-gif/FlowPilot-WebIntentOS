import crypto from 'crypto';
import { db } from '../config/db.ts';
import {
  AllowedAction,
  StructuredIntent,
  TransactionRecord,
} from '../models/schemas.ts';

export interface FailureReasonGroup {
  reason: string;
  count: number;
  percentage: number;
  totalAmount: number;
}

export interface ExecutionSummary {
  totalMatched: number;
  successfulCount: number;
  failedCount: number;
  pendingCount: number;
  totalAmount: number;
  averageAmount: number;
  failureRatePercent: number;
  mostCommonFailureReason: string | null;
  mostCommonFailureCount: number;
}

export interface ComparisonMetrics {
  successful: { count: number; totalAmount: number; sharePercent: number };
  failed: { count: number; totalAmount: number; sharePercent: number };
  pending: { count: number; totalAmount: number; sharePercent: number };
}

export interface WorkflowExecutionOutput {
  appliedFilters: StructuredIntent['filters'];
  matchedTransactions: TransactionRecord[];
  groupedByFailureReason: FailureReasonGroup[];
  summary: ExecutionSummary;
  comparison: ComparisonMetrics | null;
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

/**
 * Shared pure filter matcher used by both ExecutionEngine and VerificationEngine.
 */
export function matchesTransactionFilters(
  tx: TransactionRecord,
  filters: StructuredIntent['filters'],
  referenceNow: Date = new Date()
): boolean {
  if (filters.status && filters.status !== 'all') {
    if (tx.status !== filters.status) return false;
  }

  if (filters.paymentMethod) {
    if (tx.paymentMethod.toLowerCase() !== filters.paymentMethod.toLowerCase()) {
      return false;
    }
  }

  if (filters.failureReason) {
    if (
      !tx.failureReason ||
      !tx.failureReason.toLowerCase().includes(filters.failureReason.toLowerCase())
    ) {
      return false;
    }
  }

  if (filters.minAmount !== undefined && tx.amount < filters.minAmount) {
    return false;
  }
  if (filters.maxAmount !== undefined && tx.amount > filters.maxAmount) {
    return false;
  }

  if (filters.searchQuery) {
    const q = filters.searchQuery.toLowerCase();
    const haystack = [
      tx.transactionId,
      tx.customerReference,
      tx.customerName,
      tx.merchantCategory,
      tx.paymentMethod,
      tx.failureReason || '',
      tx.gatewayCode,
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  if (filters.date && filters.date !== 'all') {
    const txDate = new Date(tx.transactionDate);
    const startOfToday = new Date(
      referenceNow.getFullYear(),
      referenceNow.getMonth(),
      referenceNow.getDate(),
      0,
      0,
      0,
      0
    );
    const endOfToday = new Date(
      referenceNow.getFullYear(),
      referenceNow.getMonth(),
      referenceNow.getDate(),
      23,
      59,
      59,
      999
    );

    if (filters.date === 'today') {
      if (txDate < startOfToday || txDate > endOfToday) return false;
    } else if (filters.date === 'yesterday') {
      const startYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
      const endYesterday = new Date(startOfToday.getTime() - 1);
      if (txDate < startYesterday || txDate > endYesterday) return false;
    } else if (filters.date === 'last_7_days') {
      const cutoff = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
      if (txDate < cutoff || txDate > endOfToday) return false;
    } else if (filters.date === 'last_30_days') {
      const cutoff = new Date(startOfToday.getTime() - 29 * 24 * 60 * 60 * 1000);
      if (txDate < cutoff || txDate > endOfToday) return false;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
      if (tx.transactionDate.slice(0, 10) !== filters.date) return false;
    }
  }

  return true;
}

/**
 * Neutralizes CSV formula injection (=, +, -, @, tab, CR) and quotes fields properly.
 */
function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildTransactionsCsv(transactions: TransactionRecord[]): string {
  const headers = [
    'Transaction ID',
    'Customer Reference',
    'Customer Name',
    'Category',
    'Amount',
    'Currency',
    'Status',
    'Payment Method',
    'Failure Reason',
    'Gateway Code',
    'Transaction Date',
  ];
  const lines = [headers.join(',')];
  for (const tx of transactions) {
    lines.push(
      [
        tx.transactionId,
        tx.customerReference,
        tx.customerName,
        tx.merchantCategory,
        tx.amount.toFixed(2),
        tx.currency,
        tx.status,
        tx.paymentMethod,
        tx.failureReason || '',
        tx.gatewayCode,
        tx.transactionDate,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

/**
 * Executes validated workflow steps against actual persisted transaction records.
 */
export async function executeWorkflowActions(params: {
  actions: AllowedAction[];
  filters: StructuredIntent['filters'];
  userId: string;
}): Promise<WorkflowExecutionOutput> {
  const allTransactions = await db.getAllTransactions();
  const referenceNow = new Date();
  let workingSet: TransactionRecord[] = allTransactions;

  const stepTrace: WorkflowExecutionOutput['stepTrace'] = [];
  let groupedByFailureReason: FailureReasonGroup[] = [];
  let comparison: ComparisonMetrics | null = null;
  let reportMeta: WorkflowExecutionOutput['report'] = null;

  for (const action of params.actions) {
    switch (action) {
      case 'search_transactions': {
        workingSet = allTransactions.filter((tx) =>
          matchesTransactionFilters(tx, params.filters, referenceNow)
        );
        stepTrace.push({
          action,
          recordsProcessed: workingSet.length,
          outcome: `Searched ${allTransactions.length} database records; matched ${workingSet.length}.`,
        });
        break;
      }

      case 'filter_transactions': {
        workingSet = workingSet.filter((tx) =>
          matchesTransactionFilters(tx, params.filters, referenceNow)
        );
        stepTrace.push({
          action,
          recordsProcessed: workingSet.length,
          outcome: `Filtered database records using ${JSON.stringify(params.filters)}; matched ${workingSet.length} record(s).`,
        });
        break;
      }

      case 'group_transactions': {
        const failedRows = workingSet.filter((tx) => tx.status === 'failed');
        const map = new Map<string, { count: number; totalAmount: number }>();
        for (const tx of failedRows) {
          const reason = tx.failureReason || 'Unspecified Failure';
          const entry = map.get(reason) || { count: 0, totalAmount: 0 };
          entry.count += 1;
          entry.totalAmount = Number((entry.totalAmount + tx.amount).toFixed(2));
          map.set(reason, entry);
        }
        groupedByFailureReason = Array.from(map.entries())
          .map(([reason, stats]) => ({
            reason,
            count: stats.count,
            totalAmount: stats.totalAmount,
            percentage:
              failedRows.length > 0
                ? Number(((stats.count / failedRows.length) * 100).toFixed(1))
                : 0,
          }))
          .sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount);

        stepTrace.push({
          action,
          recordsProcessed: failedRows.length,
          outcome:
            groupedByFailureReason.length > 0
              ? `Grouped ${failedRows.length} failed record(s) into ${groupedByFailureReason.length} distinct failure reason(s). Top reason: ${groupedByFailureReason[0].reason} (${groupedByFailureReason[0].count}).`
              : `No failed transactions found in the filtered set to group.`,
        });
        break;
      }

      case 'compare_transactions': {
        const total = workingSet.length || 1;
        const calcBucket = (st: 'successful' | 'failed' | 'pending') => {
          const rows = workingSet.filter((tx) => tx.status === st);
          const totalAmount = Number(
            rows.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2)
          );
          return {
            count: rows.length,
            totalAmount,
            sharePercent: Number(((rows.length / total) * 100).toFixed(1)),
          };
        };
        comparison = {
          successful: calcBucket('successful'),
          failed: calcBucket('failed'),
          pending: calcBucket('pending'),
        };
        stepTrace.push({
          action,
          recordsProcessed: workingSet.length,
          outcome: `Compared outcomes: ${comparison.successful.count} successful vs ${comparison.failed.count} failed vs ${comparison.pending.count} pending.`,
        });
        break;
      }

      case 'calculate_summary': {
        // Compute failure grouping if not already done so summary always knows top failure reason
        if (groupedByFailureReason.length === 0) {
          const failedRows = workingSet.filter((tx) => tx.status === 'failed');
          const map = new Map<string, { count: number; totalAmount: number }>();
          for (const tx of failedRows) {
            const reason = tx.failureReason || 'Unspecified Failure';
            const entry = map.get(reason) || { count: 0, totalAmount: 0 };
            entry.count += 1;
            entry.totalAmount = Number((entry.totalAmount + tx.amount).toFixed(2));
            map.set(reason, entry);
          }
          groupedByFailureReason = Array.from(map.entries())
            .map(([reason, stats]) => ({
              reason,
              count: stats.count,
              totalAmount: stats.totalAmount,
              percentage:
                failedRows.length > 0
                  ? Number(((stats.count / failedRows.length) * 100).toFixed(1))
                  : 0,
            }))
            .sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount);
        }
        stepTrace.push({
          action,
          recordsProcessed: workingSet.length,
          outcome: `Calculated aggregate totals and failure rate across ${workingSet.length} matched transaction(s).`,
        });
        break;
      }

      case 'generate_report':
      case 'export_report': {
        if (!reportMeta) {
          const csvContent = buildTransactionsCsv(workingSet);
          const reportId = `RPT-${Date.now().toString(36).toUpperCase()}-${crypto
            .randomBytes(2)
            .toString('hex')
            .toUpperCase()}`;
          const dateTag = new Date().toISOString().slice(0, 10);
          const filename = `flowpilot-report-${dateTag}-${reportId.toLowerCase()}.csv`;
          const createdAt = new Date().toISOString();

          await db.saveReport({
            id: reportId,
            filename,
            createdBy: params.userId,
            createdAt,
            rowCount: workingSet.length,
            csvContent,
          });

          reportMeta = {
            id: reportId,
            filename,
            rowCount: workingSet.length,
            generatedAt: createdAt,
            downloadUrl: `/api/reports/${reportId}/download`,
          };
        }
        stepTrace.push({
          action,
          recordsProcessed: workingSet.length,
          outcome: `Persisted downloadable CSV report "${reportMeta.filename}" (${reportMeta.rowCount} rows).`,
        });
        break;
      }
    }
  }

  const successfulCount = workingSet.filter((t) => t.status === 'successful').length;
  const failedCount = workingSet.filter((t) => t.status === 'failed').length;
  const pendingCount = workingSet.filter((t) => t.status === 'pending').length;
  const totalAmount = Number(
    workingSet.reduce((sum, t) => sum + t.amount, 0).toFixed(2)
  );
  const averageAmount =
    workingSet.length > 0 ? Number((totalAmount / workingSet.length).toFixed(2)) : 0;
  const failureRatePercent =
    workingSet.length > 0 ? Number(((failedCount / workingSet.length) * 100).toFixed(1)) : 0;

  const topFailure = groupedByFailureReason[0] ?? null;

  return {
    appliedFilters: params.filters,
    matchedTransactions: workingSet,
    groupedByFailureReason,
    summary: {
      totalMatched: workingSet.length,
      successfulCount,
      failedCount,
      pendingCount,
      totalAmount,
      averageAmount,
      failureRatePercent,
      mostCommonFailureReason: topFailure ? topFailure.reason : null,
      mostCommonFailureCount: topFailure ? topFailure.count : 0,
    },
    comparison,
    report: reportMeta,
    stepTrace,
  };
}
