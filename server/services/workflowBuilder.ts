import { AllowedAction, StructuredIntent } from '../models/schemas.ts';
import { ALLOWED_ACTION_SET } from './intentEngine.ts';

export interface WorkflowStepDefinition {
  action: AllowedAction;
  label: string;
  description: string;
  sensitive: boolean;
  dependencies: AllowedAction[];
}

export const ACTION_CATALOG: Record<AllowedAction, WorkflowStepDefinition> = {
  search_transactions: {
    action: 'search_transactions',
    label: 'Search Transactions',
    description: 'Locate transactions matching specific IDs, customer references, or text queries.',
    sensitive: false,
    dependencies: [],
  },
  filter_transactions: {
    action: 'filter_transactions',
    label: 'Filter Transactions',
    description: 'Query persisted transaction records matching status, date range, method, and amount filters.',
    sensitive: false,
    dependencies: [],
  },
  group_transactions: {
    action: 'group_transactions',
    label: 'Group Failure Reasons & Categories',
    description: 'Group matched transactions by failure reason, status, and payment method to compute frequency.',
    sensitive: false,
    dependencies: ['filter_transactions'],
  },
  compare_transactions: {
    action: 'compare_transactions',
    label: 'Compare Transaction Outcomes',
    description: 'Compare successful, failed, and pending transaction volumes, counts, and rates.',
    sensitive: false,
    dependencies: ['filter_transactions'],
  },
  calculate_summary: {
    action: 'calculate_summary',
    label: 'Calculate Summary Metrics',
    description: 'Compute totals, failure rates, average amounts, and dominant failure causes.',
    sensitive: false,
    dependencies: ['filter_transactions'],
  },
  generate_report: {
    action: 'generate_report',
    label: 'Generate Structured Report',
    description: 'Compile verified transaction records and summary statistics into a structured report payload.',
    sensitive: true,
    dependencies: ['filter_transactions', 'calculate_summary'],
  },
  export_report: {
    action: 'export_report',
    label: 'Export Downloadable CSV Report',
    description: 'Persist a downloadable CSV export artifact with formula-safe sanitization.',
    sensitive: true,
    dependencies: ['generate_report'],
  },
};

const CANONICAL_ORDER: AllowedAction[] = [
  'search_transactions',
  'filter_transactions',
  'group_transactions',
  'compare_transactions',
  'calculate_summary',
  'generate_report',
  'export_report',
];

export interface BuiltWorkflow {
  valid: boolean;
  steps: WorkflowStepDefinition[];
  actionNames: AllowedAction[];
  addedDependencies: AllowedAction[];
  removedDuplicates: number;
  rejectedActions: string[];
  requiresConfirmation: boolean;
  validationNotes: string[];
}

/**
 * Converts a validated StructuredIntent into a minimal, dependency-resolved,
 * deduplicated, allowlist-enforced executable workflow.
 */
export function buildWorkflow(intent: StructuredIntent): BuiltWorkflow {
  const rejectedActions: string[] = [];
  const uniqueRequested = new Set<AllowedAction>();
  let removedDuplicates = 0;

  for (const rawAction of intent.actions) {
    if (!ALLOWED_ACTION_SET.has(rawAction)) {
      rejectedActions.push(rawAction);
      continue;
    }
    const action = rawAction as AllowedAction;
    if (uniqueRequested.has(action)) {
      removedDuplicates += 1;
    } else {
      uniqueRequested.add(action);
    }
  }

  if (rejectedActions.length > 0) {
    return {
      valid: false,
      steps: [],
      actionNames: [],
      addedDependencies: [],
      removedDuplicates,
      rejectedActions,
      requiresConfirmation: false,
      validationNotes: [`Blocked non-allowlisted actions: ${rejectedActions.join(', ')}`],
    };
  }

  // Resolve transitive dependencies automatically
  const resolved = new Set<AllowedAction>(uniqueRequested);
  const addedDependencies: AllowedAction[] = [];

  const resolveDeps = (action: AllowedAction) => {
    const def = ACTION_CATALOG[action];
    for (const dep of def.dependencies) {
      // If search_transactions is already supplying the dataset, filter_transactions is optional unless explicitly requested
      if (dep === 'filter_transactions' && resolved.has('search_transactions') && !uniqueRequested.has('filter_transactions')) {
        continue;
      }
      if (!resolved.has(dep)) {
        resolved.add(dep);
        addedDependencies.push(dep);
        resolveDeps(dep);
      }
    }
  };

  for (const action of uniqueRequested) {
    resolveDeps(action);
  }

  // Sort in minimal canonical execution order
  const orderedActions = CANONICAL_ORDER.filter((a) => resolved.has(a));
  const steps = orderedActions.map((a) => ACTION_CATALOG[a]);
  const requiresConfirmation = steps.some((s) => s.sensitive);

  const validationNotes: string[] = [
    `Validated ${orderedActions.length} allowlisted action(s) in deterministic execution order.`,
  ];
  if (addedDependencies.length > 0) {
    validationNotes.push(`Resolved required dependencies: ${addedDependencies.join(', ')}.`);
  }
  if (removedDuplicates > 0) {
    validationNotes.push(`Deduplicated ${removedDuplicates} redundant action(s).`);
  }
  if (requiresConfirmation) {
    validationNotes.push('Workflow includes sensitive report/export actions requiring explicit user confirmation.');
  }

  return {
    valid: orderedActions.length > 0,
    steps,
    actionNames: orderedActions,
    addedDependencies,
    removedDuplicates,
    rejectedActions: [],
    requiresConfirmation,
    validationNotes,
  };
}
