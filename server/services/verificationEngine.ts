import { db } from '../config/db.ts';
import {
  AllowedAction,
  StructuredIntent,
  VerificationCheck,
  VerificationResult,
} from '../models/schemas.ts';
import {
  matchesTransactionFilters,
  WorkflowExecutionOutput,
} from './executionEngine.ts';

/**
 * Independently re-queries the database after execution to verify:
 * 1. Every returned record satisfies the requested filters.
 * 2. Calculated counts and monetary totals match fresh database ground truth.
 * 3. Grouped failure frequencies sum accurately to the failed transaction count.
 * 4. If a report was requested, the persisted report artifact exists and matches rowCount.
 */
export async function verifyWorkflowExecution(params: {
  actions: AllowedAction[];
  filters: StructuredIntent['filters'];
  output: WorkflowExecutionOutput;
}): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  const checkedAt = new Date().toISOString();

  // Independent fresh database read
  const freshAll = await db.getAllTransactions();
  const referenceNow = new Date();
  const groundTruth = freshAll.filter((tx) =>
    matchesTransactionFilters(tx, params.filters, referenceNow)
  );

  // Check 1: Returned record count matches independent DB query
  const countMatches = params.output.matchedTransactions.length === groundTruth.length;
  checks.push({
    name: 'Database Record Count Parity',
    passed: countMatches,
    expected: `${groundTruth.length} matching records in DB`,
    actual: `${params.output.matchedTransactions.length} returned records`,
  });

  // Check 2: Every returned transaction satisfies filter constraints
  const allSatisfyFilters = params.output.matchedTransactions.every((tx) =>
    matchesTransactionFilters(tx, params.filters, referenceNow)
  );
  checks.push({
    name: 'Filter Constraint Adherence',
    passed: allSatisfyFilters,
    expected: '100% of returned records satisfy applied filters',
    actual: allSatisfyFilters
      ? `All ${params.output.matchedTransactions.length} record(s) verified against filter predicates`
      : 'One or more returned records violated filter predicates',
  });

  // Check 3: Summary aggregate math matches ground truth
  const expectedTotalAmount = Number(
    groundTruth.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2)
  );
  const expectedFailed = groundTruth.filter((tx) => tx.status === 'failed').length;
  const amountMatches = Math.abs(params.output.summary.totalAmount - expectedTotalAmount) < 0.02;
  const failedCountMatches = params.output.summary.failedCount === expectedFailed;
  checks.push({
    name: 'Aggregate Summary Accuracy',
    passed: amountMatches && failedCountMatches,
    expected: `Total $${expectedTotalAmount.toFixed(2)} · ${expectedFailed} failed`,
    actual: `Total $${params.output.summary.totalAmount.toFixed(2)} · ${params.output.summary.failedCount} failed`,
  });

  // Check 4: Grouping sum check (when group_transactions ran)
  if (params.actions.includes('group_transactions')) {
    const groupedSum = params.output.groupedByFailureReason.reduce(
      (sum, g) => sum + g.count,
      0
    );
    const groupValid = groupedSum === expectedFailed;
    checks.push({
      name: 'Failure Reason Grouping Integrity',
      passed: groupValid,
      expected: `Group counts sum to ${expectedFailed} failed transactions`,
      actual: `Group counts sum to ${groupedSum}`,
    });
  }

  // Check 5: Report artifact existence (when generate_report or export_report ran)
  if (
    params.actions.includes('generate_report') ||
    params.actions.includes('export_report')
  ) {
    const reportId = params.output.report?.id;
    const savedReport = reportId ? await db.getReportById(reportId) : null;
    const reportValid = Boolean(
      savedReport &&
        savedReport.csvContent.length > 0 &&
        savedReport.rowCount === groundTruth.length
    );
    checks.push({
      name: 'Generated Report Persistence',
      passed: reportValid,
      expected: `Persisted CSV report with ${groundTruth.length} rows`,
      actual: savedReport
        ? `Verified report ${savedReport.id} (${savedReport.rowCount} rows, ${savedReport.csvContent.length} bytes)`
        : 'Report artifact missing in database',
    });
  }

  const verified = checks.every((c) => c.passed);
  return {
    verified,
    checkedAt,
    summary: verified
      ? `All ${checks.length} post-execution state verification checks passed against live database.`
      : `Verification failed: ${checks.filter((c) => !c.passed).map((c) => c.name).join(', ')}.`,
    checks,
  };
}
