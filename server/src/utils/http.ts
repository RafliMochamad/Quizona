import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// P1001/P1017: a pooled DB connection dropped before the query ran, so the query never executed and is safe to replay.
const TRANSIENT_DB_CODES = new Set(['P1001', 'P1017']);

async function runWithDbRetry(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    return await fn(req, res, next);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code && TRANSIENT_DB_CODES.has(code) && !res.headersSent) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return await fn(req, res, next);
    }
    throw err;
  }
}

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(runWithDbRetry(fn, req, res, next)).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.errors[0]?.message || 'Invalid input', issues: err.issues });
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message });
  }
  const e = err as { code?: string; message?: string; status?: number };
  if (e?.code === 'P2002') return res.status(409).json({ error: 'That value is already in use' });
  if (e?.code === 'P2025') return res.status(404).json({ error: 'Not found' });
  if (e?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File is too large (max 8 MB)' });
  console.error('[error]', err);
  return res.status(e?.status || 500).json({ error: e?.message || 'Internal server error' });
}

export function generateCode(length: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function toInt(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}
