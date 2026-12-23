import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { AppError, asyncHandler } from '../utils/http';
import { gameEngine } from '../services/gameEngine';

const router = Router();

/** Public: check whether a PIN is valid (used by the join flow). */
router.get(
  '/pin/:pin',
  asyncHandler(async (req, res) => {
    const result = await gameEngine.checkPin(String(req.params.pin || ''));
    res.json(result);
  }),
);

/** Host: list my recent sessions. */
router.get(
  '/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const quizId = req.query.quizId ? String(req.query.quizId) : undefined;
    const sessions = await prisma.gameSession.findMany({
      where: { hostId: req.user!.id, ...(quizId ? { quizId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        quiz: { select: { id: true, title: true, coverImage: true, theme: true } },
        _count: { select: { players: true, answers: true } },
        report: { select: { id: true, averageScore: true, averageAccuracy: true } },
      },
    });
    res.json({ sessions });
  }),
);

/** Host: inspect one session. */
router.get(
  '/sessions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await prisma.gameSession.findUnique({
      where: { id: req.params.id },
      include: { quiz: { select: { id: true, title: true } }, players: { orderBy: { score: 'desc' } }, report: true },
    });
    if (!session) throw new AppError(404, 'Session not found');
    if (session.hostId !== req.user!.id) throw new AppError(403, 'Not your session');
    res.json({ session });
  }),
);

export default router;
