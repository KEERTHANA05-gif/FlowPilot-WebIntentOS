import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Invalid request payload',
      details: err.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      })),
    });
    return;
  }

  console.error('[FlowPilot API Error]', err);
  res.status(500).json({
    error: 'An unexpected server error occurred. Please retry the operation.',
  });
}
