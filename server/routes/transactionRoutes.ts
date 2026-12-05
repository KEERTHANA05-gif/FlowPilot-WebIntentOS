import { Router } from 'express';
import { db } from '../config/db.ts';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { TransactionRecord } from '../models/schemas.ts';
import { matchesTransactionFilters } from '../services/executionEngine.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const date = typeof req.query.date === 'string' ? req.query.date : 'all';
    const paymentMethod =
      typeof req.query.paymentMethod === 'string' && req.query.paymentMethod !== 'all'
        ? req.query.paymentMethod
        : undefined;
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'transactionDate';
    const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 15));

    const all = await db.getAllTransactions();
    const filtered = all.filter((tx) =>
      matchesTransactionFilters(tx, {
        status: status as 'successful' | 'failed' | 'pending' | 'all',
        date,
        paymentMethod,
        searchQuery: search || undefined,
      })
    );

    filtered.sort((a: TransactionRecord, b: TransactionRecord) => {
      if (sortBy === 'amount') return (a.amount - b.amount) * sortDir;
      if (sortBy === 'status') return a.status.localeCompare(b.status) * sortDir;
      if (sortBy === 'transactionId')
        return a.transactionId.localeCompare(b.transactionId) * sortDir;
      return (
        (new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime()) *
        sortDir
      );
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const items = filtered.slice(offset, offset + limit);

    res.json({
      transactions: items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/summary', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const all = await db.getAllTransactions();
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'manager';
    const workflows = await db.listWorkflows({
      userId: isPrivileged ? undefined : req.user!.id,
    });

    const successful = all.filter((t) => t.status === 'successful');
    const failed = all.filter((t) => t.status === 'failed');
    const pending = all.filter((t) => t.status === 'pending');

    const totalVolume = Number(all.reduce((s, t) => s + t.amount, 0).toFixed(2));
    const failedVolume = Number(failed.reduce((s, t) => s + t.amount, 0).toFixed(2));
    const failureRate =
      all.length > 0 ? Number(((failed.length / all.length) * 100).toFixed(1)) : 0;

    const reasonCounts = new Map<string, number>();
    for (const tx of failed) {
      const r = tx.failureReason || 'Unspecified';
      reasonCounts.set(r, (reasonCounts.get(r) || 0) + 1);
    }
    const topReasonEntry = Array.from(reasonCounts.entries()).sort((a, b) => b[1] - a[1])[0];

    const todayTransactions = all.filter((tx) =>
      matchesTransactionFilters(tx, { date: 'today' })
    );

    res.json({
      totalTransactions: all.length,
      successfulTransactions: successful.length,
      failedTransactions: failed.length,
      pendingTransactions: pending.length,
      totalVolume,
      failedVolume,
      failureRate,
      workflowsExecuted: workflows.length,
      todayCount: todayTransactions.length,
      todayFailedCount: todayTransactions.filter((t) => t.status === 'failed').length,
      mostCommonFailureReason: topReasonEntry ? topReasonEntry[0] : null,
      mostCommonFailureCount: topReasonEntry ? topReasonEntry[1] : 0,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date : 'all';
    const paymentMethod =
      typeof req.query.paymentMethod === 'string' && req.query.paymentMethod !== 'all'
        ? req.query.paymentMethod
        : undefined;

    const all = await db.getAllTransactions();
    const filtered = all.filter((tx) =>
      matchesTransactionFilters(tx, { date, paymentMethod })
    );

    const successful = filtered.filter((t) => t.status === 'successful');
    const failed = filtered.filter((t) => t.status === 'failed');
    const pending = filtered.filter((t) => t.status === 'pending');

    const totalAmount = Number(filtered.reduce((s, t) => s + t.amount, 0).toFixed(2));
    const successfulAmount = Number(successful.reduce((s, t) => s + t.amount, 0).toFixed(2));
    const failedAmount = Number(failed.reduce((s, t) => s + t.amount, 0).toFixed(2));

    // Failure reason distribution
    const reasonMap = new Map<string, { count: number; amount: number }>();
    for (const tx of failed) {
      const key = tx.failureReason || 'Unspecified';
      const entry = reasonMap.get(key) || { count: 0, amount: 0 };
      entry.count += 1;
      entry.amount = Number((entry.amount + tx.amount).toFixed(2));
      reasonMap.set(key, entry);
    }
    const failureReasonDistribution = Array.from(reasonMap.entries())
      .map(([reason, stats]) => ({
        reason,
        count: stats.count,
        amount: stats.amount,
        share: failed.length > 0 ? Number(((stats.count / failed.length) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    // Daily trends
    const dayMap = new Map<
      string,
      { date: string; successful: number; failed: number; pending: number; volume: number }
    >();
    for (const tx of filtered) {
      const dayKey = tx.transactionDate.slice(0, 10);
      const entry = dayMap.get(dayKey) || {
        date: dayKey,
        successful: 0,
        failed: 0,
        pending: 0,
        volume: 0,
      };
      if (tx.status === 'successful') entry.successful += 1;
      else if (tx.status === 'failed') entry.failed += 1;
      else entry.pending += 1;
      entry.volume = Number((entry.volume + tx.amount).toFixed(2));
      dayMap.set(dayKey, entry);
    }
    const dailyTrends = Array.from(dayMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // Payment method analytics
    const methodMap = new Map<
      string,
      { method: string; total: number; failed: number; amount: number }
    >();
    for (const tx of filtered) {
      const entry = methodMap.get(tx.paymentMethod) || {
        method: tx.paymentMethod,
        total: 0,
        failed: 0,
        amount: 0,
      };
      entry.total += 1;
      if (tx.status === 'failed') entry.failed += 1;
      entry.amount = Number((entry.amount + tx.amount).toFixed(2));
      methodMap.set(tx.paymentMethod, entry);
    }
    const paymentMethodBreakdown = Array.from(methodMap.values()).sort(
      (a, b) => b.amount - a.amount
    );

    res.json({
      totals: {
        totalTransactions: filtered.length,
        successful: successful.length,
        failed: failed.length,
        pending: pending.length,
        failureRate:
          filtered.length > 0
            ? Number(((failed.length / filtered.length) * 100).toFixed(1))
            : 0,
        totalAmount,
        successfulAmount,
        failedAmount,
        averageAmount:
          filtered.length > 0 ? Number((totalAmount / filtered.length).toFixed(2)) : 0,
        mostCommonFailureReason: failureReasonDistribution[0]?.reason ?? null,
        mostCommonFailureCount: failureReasonDistribution[0]?.count ?? 0,
      },
      statusBreakdown: [
        { name: 'Successful', count: successful.length, amount: successfulAmount },
        { name: 'Failed', count: failed.length, amount: failedAmount },
        {
          name: 'Pending',
          count: pending.length,
          amount: Number(pending.reduce((s, t) => s + t.amount, 0).toFixed(2)),
        },
      ],
      failureReasonDistribution,
      dailyTrends,
      paymentMethodBreakdown,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
