import { AllowedAction, PermissionDecision, UserRole } from '../models/schemas.ts';
import { ACTION_CATALOG } from './workflowBuilder.ts';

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

export const ROLE_POLICIES: Record<UserRole, RolePolicy> = {
  admin: {
    role: 'admin',
    displayName: 'Administrator',
    description:
      'Full platform governance: user role management, organization-wide audit inspection, and unrestricted workflow execution.',
    allowedActions: [
      'filter_transactions',
      'group_transactions',
      'calculate_summary',
      'compare_transactions',
      'search_transactions',
      'generate_report',
      'export_report',
    ],
    capabilities: {
      manageUsers: true,
      viewAllAuditLogs: true,
      managePermissions: true,
      viewAnalytics: true,
      generateReports: true,
      exportCsv: true,
    },
  },
  manager: {
    role: 'manager',
    displayName: 'Operations Manager',
    description:
      'Analytics oversight, report generation, CSV exports, and permitted operational workflows.',
    allowedActions: [
      'filter_transactions',
      'group_transactions',
      'calculate_summary',
      'compare_transactions',
      'search_transactions',
      'generate_report',
      'export_report',
    ],
    capabilities: {
      manageUsers: false,
      viewAllAuditLogs: true,
      managePermissions: false,
      viewAnalytics: true,
      generateReports: true,
      exportCsv: true,
    },
  },
  analyst: {
    role: 'analyst',
    displayName: 'Risk Analyst',
    description:
      'Transaction investigation: filtering, failure grouping, summary calculations, and record comparison. Report export requires Manager or Admin authorization.',
    allowedActions: [
      'filter_transactions',
      'group_transactions',
      'calculate_summary',
      'compare_transactions',
      'search_transactions',
    ],
    capabilities: {
      manageUsers: false,
      viewAllAuditLogs: false,
      managePermissions: false,
      viewAnalytics: true,
      generateReports: false,
      exportCsv: false,
    },
  },
};

/**
 * Independently evaluates every workflow action against the authenticated user's
 * server-side role from the database. Never trusts client-provided roles.
 */
export function evaluateWorkflowPermissions(
  role: UserRole,
  actions: AllowedAction[]
): PermissionDecision {
  const policy = ROLE_POLICIES[role];
  const allowedSet = new Set<AllowedAction>(policy.allowedActions);

  const checkedActions = actions.map((action) => {
    const isAllowed = allowedSet.has(action);
    const stepDef = ACTION_CATALOG[action];
    const requiresConfirmation = Boolean(stepDef?.sensitive);

    return {
      action,
      allowed: isAllowed,
      requiresConfirmation,
      reason: isAllowed
        ? requiresConfirmation
          ? `Permitted for ${policy.displayName} (requires explicit user confirmation)`
          : `Permitted for ${policy.displayName}`
        : `Role "${role}" is not authorized to execute "${action}". Requires Manager or Admin privileges.`,
    };
  });

  const deniedActions = checkedActions.filter((c) => !c.allowed).map((c) => c.action);
  const allowed = deniedActions.length === 0;
  const requiresConfirmation =
    allowed && checkedActions.some((c) => c.requiresConfirmation);

  const summary = allowed
    ? requiresConfirmation
      ? `All ${actions.length} action(s) authorized for role "${role}". Explicit confirmation required for sensitive report/export steps.`
      : `All ${actions.length} action(s) authorized for role "${role}".`
    : `Permission denied for role "${role}": unauthorized action(s) [${deniedActions.join(', ')}].`;

  return {
    allowed,
    role,
    checkedActions,
    deniedActions,
    requiresConfirmation,
    summary,
  };
}
