import { Router } from 'express';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user!.id;
    const [quizCount, sessionCount, reports, assignmentCount, recentQuizzes, recentSessions] = await Promise.all([
      prisma.quiz.count({ where: { creatorId: userId } }),
      prisma.gameSession.count({ where: { hostId: userId } }),
      prisma.quizReport.findMany({ where: { hostId: userId }, select: { totalPlayers: true, averageScore: true, averageAccuracy: true, createdAt: true, sessionId: true } }),
      prisma.assignment.count({ where: { hostId: userId } }),
      prisma.quiz.findMany({
        where: { creatorId: userId },
        orderBy: { updatedAt: 'desc' },
        take: 6,
        include: { _count: { select: { questions: true, sessions: true } } },
      }),
      prisma.gameSession.findMany({
        where: { hostId: userId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          quiz: { select: { id: true, title: true, coverImage: true, theme: true } },
          _count: { select: { players: true } },
          report: { select: { id: true, averageScore: true, averageAccuracy: true } },
        },
      }),
    ]);

    const totalParticipants = reports.reduce((sum, r) => sum + r.totalPlayers, 0);
    const avgScore = reports.length > 0 ? Math.round((reports.reduce((s, r) => s + r.averageScore, 0) / reports.length) * 10) / 10 : 0;
    const avgAccuracy = reports.length > 0 ? Math.round((reports.reduce((s, r) => s + r.averageAccuracy, 0) / reports.length) * 10) / 10 : 0;

    const activity = [
      ...recentQuizzes.slice(0, 4).map((q) => ({
        type: 'quiz' as const,
        id: q.id,
        title: q.title,
        at: q.updatedAt,
        meta: q.published ? 'Updated' : 'Draft saved',
      })),
      ...recentSessions
        .filter((s) => s.status === 'FINISHED')
        .slice(0, 4)
        .map((s) => ({
          type: 'session' as const,
          id: s.id,
          title: s.quiz.title,
          at: s.finishedAt || s.createdAt,
          meta: `Game PIN ${s.pin} - ${s._count.players} players`,
        })),
    ]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 7);

    res.json({
      stats: {
        totalQuizzes: quizCount,
        totalGames: sessionCount,
        totalParticipants,
        averageScore: avgScore,
        averageAccuracy: avgAccuracy,
        totalAssignments: assignmentCount,
        totalReports: reports.length,
      },
      recentQuizzes,
      recentSessions,
      activity,
    });
  }),
);

export default router;
