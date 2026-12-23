import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { AppError, asyncHandler } from '../utils/http';

const router = Router();

function reportFilters(userId: string, query: Record<string, unknown>): Prisma.QuizReportWhereInput {
  return {
    hostId: userId,
    ...(query.quizId ? { quizId: String(query.quizId) } : {}),
    ...(query.sessionId ? { sessionId: String(query.sessionId) } : {}),
  };
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(',');
}

/** List reports for the logged-in host. */
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const reports = await prisma.quizReport.findMany({
      where: reportFilters(req.user!.id, req.query),
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        quiz: { select: { id: true, title: true, coverImage: true, theme: true, category: true } },
        session: { select: { id: true, pin: true, createdAt: true, finishedAt: true, startedAt: true, _count: { select: { players: true } } } },
      },
    });
    const quizzes = await prisma.quiz.findMany({
      where: { creatorId: req.user!.id, reports: { some: {} } },
      select: { id: true, title: true },
      orderBy: { title: 'asc' },
    });
    res.json({ reports, quizzes });
  }),
);

/** CSV export of players and question analysis. */
router.get(
  '/export.csv',
  requireAuth,
  asyncHandler(async (req, res) => {
    const reports = await prisma.quizReport.findMany({
      where: reportFilters(req.user!.id, req.query),
      orderBy: { createdAt: 'desc' },
      include: { quiz: { select: { title: true } } },
    });
    const lines: string[] = [];
    lines.push(csvRow(['Session PIN', 'Quiz', 'Finished at', 'Player rank', 'Nickname', 'Score', 'Correct', 'Incorrect', 'Unanswered', 'Accuracy %', 'Avg response time (ms)']));
    for (const r of reports) {
      const p = r.payload as any;
      for (const pl of p?.players || []) {
        lines.push(
          csvRow([
            r.sessionId ? p?.session?.pin || '' : '',
            r.quiz.title,
            p?.session?.finishedAt || r.createdAt.toISOString(),
            pl.rank,
            pl.nickname,
            pl.score,
            pl.correct,
            pl.incorrect,
            pl.unanswered,
            pl.accuracy,
            pl.avgResponseTimeMs,
          ]),
        );
      }
    }
    lines.push('');
    lines.push(csvRow(['Session PIN', 'Quiz', 'Question #', 'Type', 'Question', 'Correct answer', 'Answered', 'Correct', 'Incorrect', 'Accuracy %', 'Avg response time (ms)', 'Distribution']));
    for (const r of reports) {
      const p = r.payload as any;
      for (const q of p?.questions || []) {
        const dist = (q.distribution || []).map((d: any) => `${d.label}: ${d.count}`).join(' | ');
        lines.push(
          csvRow([
            p?.session?.pin || '',
            r.quiz.title,
            q.order,
            q.type,
            q.text,
            q.correctAnswerText || '',
            q.answered,
            q.correct,
            q.incorrect,
            q.accuracy,
            q.avgResponseTimeMs,
            dist,
          ]),
        );
      }
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="quizora-report.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  }),
);

/** Full report for one session (by sessionId). */
router.get(
  '/:sessionId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const report = await prisma.quizReport.findUnique({
      where: { sessionId: req.params.sessionId },
      include: {
        quiz: { select: { id: true, title: true, coverImage: true, theme: true, category: true } },
        session: { select: { id: true, pin: true, createdAt: true, startedAt: true, finishedAt: true, status: true } },
      },
    });
    if (!report) throw new AppError(404, 'Report not found for this session');
    if (report.hostId !== req.user!.id) throw new AppError(403, 'Not your report');
    res.json({ report, payload: report.payload });
  }),
);

export default router;
