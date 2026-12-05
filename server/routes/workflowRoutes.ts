import { Router } from 'express';
import { z } from 'zod';
import { db } from '../config/db.ts';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.ts';
import { planWorkflow, runFullWorkflow } from '../services/workflowOrchestrator.ts';

export const intentRouter = Router();
export const workflowRouter = Router();

const understandSchema = z.object({
  prompt: z.string().trim().min(3, 'Please enter a natural-language goal').max(600),
  clarificationAnswer: z.string().trim().max(300).optional(),
  engineMode: z.enum(['ollama', 'deterministic']).optional(),
});

const executeSchema = z.object({
  prompt: z.string().trim().min(3).max(600),
  clarificationAnswer: z.string().trim().max(300).optional(),
  engineMode: z.enum(['ollama', 'deterministic']).optional(),
  confirmedSensitive: z.boolean().optional(),
  precomputedIntent: z.record(z.string(), z.unknown()).optional(),
});

intentRouter.post('/understand', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = understandSchema.parse(req.body);
    const plan = await planWorkflow({
      prompt: parsed.prompt,
      clarificationAnswer: parsed.clarificationAnswer,
      engineMode: parsed.engineMode,
      user: req.user!,
    });

    const httpCode =
      plan.errorCode === 'OLLAMA_UNAVAILABLE'
        ? 503
        : plan.status === 'permission_denied'
          ? 200
          : 200;

    res.status(httpCode).json(plan);
  } catch (err) {
    next(err);
  }
});

intentRouter.get('/history', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'manager';
    const logs = await db.listAuditLogs({
      userId: isPrivileged ? undefined : req.user!.id,
    });
    res.json({ history: logs });
  } catch (err) {
    next(err);
  }
});

workflowRouter.post('/execute', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = executeSchema.parse(req.body);
    const record = await runFullWorkflow({
      prompt: parsed.prompt,
      clarificationAnswer: parsed.clarificationAnswer,
      engineMode: parsed.engineMode,
      confirmedSensitive: parsed.confirmedSensitive,
      precomputedIntent: parsed.precomputedIntent as never,
      user: req.user!,
    });

    res.status(200).json({ workflow: record });
  } catch (err) {
    next(err);
  }
});

workflowRouter.get('/history', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'manager';
    const workflows = await db.listWorkflows({
      userId: isPrivileged ? undefined : req.user!.id,
    });
    res.json({ workflows });
  } catch (err) {
    next(err);
  }
});

workflowRouter.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const wf = await db.getWorkflowById(req.params.id);
    if (!wf) {
      res.status(404).json({ error: 'Workflow execution record not found.' });
      return;
    }
    const isPrivileged = req.user!.role === 'admin' || req.user!.role === 'manager';
    if (!isPrivileged && wf.userId !== req.user!.id) {
      res.status(403).json({ error: 'You do not have permission to view this workflow record.' });
      return;
    }
    res.json({ workflow: wf });
  } catch (err) {
    next(err);
  }
});
