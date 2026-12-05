import { Router } from 'express';
import { z } from 'zod';
import { db } from '../config/db.ts';
import { AuthenticatedRequest, requireAuth, requireRoles } from '../middleware/auth.ts';
import { toSafeUser } from '../models/schemas.ts';
import {
  buildTransactionsCsv,
  matchesTransactionFilters,
} from '../services/executionEngine.ts';
import { checkOllamaHealth } from '../services/intentEngine.ts';
import { ROLE_POLICIES } from '../services/permissionEngine.ts';
import { ACTION_CATALOG } from '../services/workflowBuilder.ts';

export const healthRouter = Router();
export const auditRouter = Router();
export const userRouter = Router();
export const permissionRouter = Router();
export const reportRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const [ollamaStatus] = await Promise.all([checkOllamaHealth()]);
  const dbStatus = db.getStatus();
  res.json({
    backend: {
      status: 'connected',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    database: dbStatus,
    aiEngine: ollamaStatus,
  });
});

// Audit Trail (append-only, never modifiable via API)
auditRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const date = typeof req.query.date === 'string' ? req.query.date : 'all';
    const role = typeof req.query.role === 'string' ? req.query.role : 'all';
    const userFilter = typeof req.query.userId === 'string' ? req.query.userId : undefined;

    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'manager';
    const logs = await db.listAuditLogs({
      userId: isPrivileged ? userFilter : req.user!.id,
      status,
      date,
      role: isPrivileged ? role : undefined,
    });

    res.json({
      auditLogs: logs,
      scope: isPrivileged ? 'organization' : 'self',
    });
  } catch (err) {
    next(err);
  }
});

// Users & Role Management (Admin-only)
userRouter.get('/', requireAuth, requireRoles('admin'), async (_req, res, next) => {
  try {
    const users = await db.listUsers();
    res.json({ users: users.map(toSafeUser) });
  } catch (err) {
    next(err);
  }
});

const updateRoleSchema = z.object({
  role: z.enum(['admin', 'manager', 'analyst']),
});

userRouter.patch(
  '/:id/role',
  requireAuth,
  requireRoles('admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = updateRoleSchema.parse(req.body);
      if (req.params.id === req.user!.id && parsed.role !== 'admin') {
        res
          .status(400)
          .json({ error: 'Administrators cannot demote their own active account.' });
        return;
      }
      const updated = await db.updateUserRole(req.params.id, parsed.role);
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: toSafeUser(updated) });
    } catch (err) {
      next(err);
    }
  }
);

// Permissions Matrix & Current User Policy
permissionRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
  const currentPolicy = ROLE_POLICIES[req.user!.role];
  res.json({
    currentUser: req.user,
    currentPolicy,
    roles: Object.values(ROLE_POLICIES),
    actions: Object.values(ACTION_CATALOG),
  });
});

// Direct Report Export (Manager or Admin only)
reportRouter.get(
  '/export',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const date = typeof req.query.date === 'string' ? req.query.date : 'all';
      const all = await db.getAllTransactions();
      const filtered = all.filter((tx) =>
        matchesTransactionFilters(tx, {
          status: status as 'successful' | 'failed' | 'pending' | 'all',
          date,
        })
      );
      const csv = buildTransactionsCsv(filtered);
      const filename = `flowpilot-transactions-${new Date().toISOString().slice(0, 10)}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

// Download a Workflow-Generated Report Artifact
reportRouter.get(
  '/:id/download',
  requireAuth,
  requireRoles('admin', 'manager'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const report = await db.getReportById(req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Generated report artifact not found.' });
        return;
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
      res.send(report.csvContent);
    } catch (err) {
      next(err);
    }
  }
);
