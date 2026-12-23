import { Router } from 'express';
import crypto from 'node:crypto';
import { ParticipantStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { requireAuth } from '../middleware/auth';
import { AppError, asyncHandler, generateCode } from '../utils/http';
import { quizInclude, toRuntimeQuestions, publicQuestion } from '../services/quizMapper';
import { gradeAnswer, maxPointsFor } from '../utils/scoring';

const router = Router();

interface StoredAnswer {
  questionId: string;
  answer: { selectedOptionIds?: string[]; text?: string; order?: string[] };
  isCorrect: boolean | null;
  points: number;
  maxPoints: number;
  timeTakenMs: number;
  answeredAt: string;
}

const nicknameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a nickname')
  .max(20, 'Nickname must be 20 characters or less')
  .regex(/^[\w .\-]+$/, 'Nickname can only use letters, numbers, spaces, . _ -');

function isClosed(deadline: Date | null): boolean {
  return !!deadline && Date.now() > deadline.getTime();
}

// ------------------------------------------------------------------ host
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        quizId: z.string().min(1),
        deadline: z.string().datetime().nullable().optional().or(z.literal('').transform(() => null)),
        timeLimitSec: z.number().int().min(60).max(14400).nullable().optional(),
      })
      .parse(req.body);
    const quiz = await prisma.quiz.findUnique({ where: { id: data.quizId }, include: quizInclude });
    if (!quiz) throw new AppError(404, 'Quiz not found');
    if (quiz.creatorId !== req.user!.id) throw new AppError(403, 'You can only assign your own quizzes');
    if (quiz.questions.length === 0) throw new AppError(400, 'Add at least one question before assigning');
    let deadline: Date | null = data.deadline ? new Date(data.deadline) : null;
    if (deadline && deadline.getTime() < Date.now()) throw new AppError(400, 'The deadline must be in the future');
    let code = generateCode(8);
    for (let i = 0; i < 10; i++) {
      const clash = await prisma.assignment.findUnique({ where: { code }, select: { id: true } });
      if (!clash) break;
      code = generateCode(8);
    }
    const assignment = await prisma.assignment.create({
      data: { code, quizId: quiz.id, hostId: req.user!.id, deadline, timeLimitSec: data.timeLimitSec ?? null },
      include: { quiz: { select: { id: true, title: true, coverImage: true, theme: true, category: true } } },
    });
    res.status(201).json({ assignment });
  }),
);

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const assignments = await prisma.assignment.findMany({
      where: { hostId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        quiz: { select: { id: true, title: true, coverImage: true, theme: true, category: true, _count: { select: { questions: true } } } },
        participants: { orderBy: { score: 'desc' } },
      },
    });
    res.json({ assignments });
  }),
);

router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const a = await prisma.assignment.findUnique({ where: { id: req.params.id } });
    if (!a) throw new AppError(404, 'Assignment not found');
    if (a.hostId !== req.user!.id) throw new AppError(403, 'You can only delete your own assignments');
    await prisma.assignment.delete({ where: { id: a.id } });
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ participant (public)
router.get(
  '/code/:code',
  asyncHandler(async (req, res) => {
    const assignment = await prisma.assignment.findUnique({
      where: { code: req.params.code.toUpperCase() },
      include: { quiz: { include: { _count: { select: { questions: true } }, creator: { select: { name: true } } } }, _count: { select: { participants: true } } },
    });
    if (!assignment) throw new AppError(404, 'Assignment not found. Check the code and try again.');
    res.json({
      code: assignment.code,
      quizTitle: assignment.quiz.title,
      creatorName: assignment.quiz.creator.name,
      questionCount: assignment.quiz._count.questions,
      deadline: assignment.deadline,
      timeLimitSec: assignment.timeLimitSec,
      participantCount: assignment._count.participants,
      closed: isClosed(assignment.deadline),
      started: assignment._count.participants > 0,
    });
  }),
);

router.post(
  '/code/:code/join',
  asyncHandler(async (req, res) => {
    const nickname = nicknameSchema.parse(z.object({ nickname: z.string() }).parse(req.body).nickname).replace(/\s+/g, ' ');
    const assignment = await prisma.assignment.findUnique({
      where: { code: req.params.code.toUpperCase() },
      include: { quiz: { include: { questions: { include: { options: true } } } } },
    });
    if (!assignment) throw new AppError(404, 'Assignment not found. Check the code and try again.');
    if (isClosed(assignment.deadline)) throw new AppError(400, 'This assignment is closed. The deadline has passed.');
    const duplicate = await prisma.assignmentParticipant.findFirst({
      where: { assignmentId: assignment.id, nickname: { equals: nickname, mode: 'insensitive' } },
    });
    if (duplicate) throw new AppError(409, 'That nickname has already joined this assignment. Add a letter or number to make it unique.');
    const maxScore = toRuntimeQuestions(assignment.quiz).reduce((sum, q) => sum + maxPointsFor(q), 0);
    const token = crypto.randomBytes(24).toString('hex');
    const participant = await prisma.assignmentParticipant.create({
      data: { assignmentId: assignment.id, nickname, token, maxScore },
    });
    res.status(201).json({ token: participant.token, nickname: participant.nickname, code: assignment.code });
  }),
);

async function loadParticipant(token: string) {
  const participant = await prisma.assignmentParticipant.findUnique({
    where: { token },
    include: {
      assignment: {
        include: {
          quiz: { include: quizInclude },
          host: { select: { name: true } },
        },
      },
    },
  });
  if (!participant) throw new AppError(404, 'This assignment link is not valid');
  return participant;
}

function reviewFor(participant: { answers: Prisma.JsonValue; assignment: { quiz: any } }, questions: ReturnType<typeof toRuntimeQuestions>, currentIndex: number) {
  const stored = (Array.isArray(participant.answers) ? participant.answers : []) as unknown as StoredAnswer[];
  const byQ = new Map(stored.map((a) => [a.questionId, a]));
  return questions.slice(0, currentIndex).map((q, i) => {
    const a = byQ.get(q.id);
    const correctOrder = q.type === 'PUZZLE' ? [...q.options].sort((x, y) => x.order - y.order).map((o) => o.id) : [];
    const correctLabels: Record<string, string> = {};
    q.options.forEach((o) => (correctLabels[o.id] = o.text));
    return {
      questionId: q.id,
      order: i + 1,
      type: q.type,
      text: q.text,
      explanation: q.explanation || null,
      yourAnswer: a?.answer || null,
      isCorrect: a?.isCorrect ?? null,
      points: a?.points ?? 0,
      maxPoints: a?.maxPoints ?? maxPointsFor(q),
      timeTakenMs: a?.timeTakenMs ?? 0,
      correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
      correctOrder,
      acceptedAnswers: q.acceptedAnswers,
      correctText: q.options.filter((o) => o.isCorrect).map((o) => o.text).join(', '),
      optionLabels: correctLabels,
    };
  });
}

/** Participant: fetch current state (resume support). */
router.get(
  '/participant/:token',
  asyncHandler(async (req, res) => {
    const participant = await loadParticipant(req.params.token);
    const { assignment } = participant;
    const runtime = toRuntimeQuestions(assignment.quiz);
    const closed = isClosed(assignment.deadline);
    const timeExpired = !!assignment.timeLimitSec && Date.now() - participant.startedAt.getTime() > assignment.timeLimitSec * 1000 + 5000;
    let status = participant.status;
    if (status === ParticipantStatus.IN_PROGRESS && (closed || timeExpired)) {
      await prisma.assignmentParticipant.update({
        where: { id: participant.id },
        data: { status: ParticipantStatus.COMPLETED, completedAt: new Date() },
      });
      status = ParticipantStatus.COMPLETED;
    }
    const current = runtime[participant.currentIndex];
    const completed = status === ParticipantStatus.COMPLETED;
    res.json({
      code: assignment.code,
      quizTitle: assignment.quiz.title,
      hostName: assignment.host.name,
      deadline: assignment.deadline,
      timeLimitSec: assignment.timeLimitSec,
      closed: closed && !completed,
      nickname: participant.nickname,
      status,
      score: participant.score,
      maxScore: participant.maxScore,
      currentIndex: participant.currentIndex,
      totalQuestions: runtime.length,
      startedAt: participant.startedAt,
      completedAt: participant.completedAt,
      question: completed || !current ? null : publicQuestion(current),
      timeLeftSec: assignment.timeLimitSec
        ? Math.max(0, assignment.timeLimitSec - Math.floor((Date.now() - participant.startedAt.getTime()) / 1000))
        : null,
      review: completed ? reviewFor(participant, runtime, runtime.length) : [],
    });
  }),
);

/** Participant: submit one answer. The server grades it and enforces order/limits. */
router.post(
  '/participant/:token/answer',
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        questionId: z.string().min(1),
        elapsedMs: z.number().min(0).max(3_600_000).default(0),
        answer: z.object({
          selectedOptionIds: z.array(z.string()).max(10).optional(),
          text: z.string().max(1000).optional(),
          order: z.array(z.string()).max(10).optional(),
        }),
      })
      .parse(req.body);
    const participant = await loadParticipant(req.params.token);
    const { assignment } = participant;
    if (participant.status === ParticipantStatus.COMPLETED) throw new AppError(400, 'You have already completed this assignment');
    if (isClosed(assignment.deadline)) throw new AppError(400, 'This assignment is closed. The deadline has passed.');
    const runtime = toRuntimeQuestions(assignment.quiz);
    const q = runtime[participant.currentIndex];
    if (!q) throw new AppError(400, 'There are no more questions');
    if (q.id !== data.questionId) throw new AppError(400, 'This question is no longer active');

    const now = Date.now();
    const sinceStart = now - participant.startedAt.getTime();
    if (assignment.timeLimitSec && sinceStart > assignment.timeLimitSec * 1000 + 5000) {
      await prisma.assignmentParticipant.update({
        where: { id: participant.id },
        data: { status: ParticipantStatus.COMPLETED, completedAt: new Date(now) },
      });
      throw new AppError(400, 'Time is up. Your assignment has been submitted.');
    }
    // Never trust the client clock beyond the real elapsed time since the attempt started.
    const elapsedMs = Math.max(0, Math.min(Math.round(data.elapsedMs), sinceStart));

    let answer: { selectedOptionIds?: string[]; text?: string; order?: string[] } = {};
    if (q.type === 'QUIZ' || q.type === 'TRUE_FALSE' || q.type === 'POLL') {
      const valid = new Set(q.options.map((o) => o.id));
      const selected = (data.answer.selectedOptionIds || []).filter((id) => valid.has(id));
      answer = { selectedOptionIds: q.type === 'QUIZ' ? [...new Set(selected)].slice(0, 6) : selected.slice(0, 1) };
    } else if (q.type === 'PUZZLE') {
      const valid = new Set(q.options.map((o) => o.id));
      answer = { order: (data.answer.order || []).filter((id) => valid.has(id)).slice(0, 10) };
    } else if (q.type === 'SHORT_ANSWER') {
      answer = { text: (data.answer.text || '').trim().slice(0, 120) };
    } else if (q.type === 'WORD_CLOUD') {
      answer = { text: (data.answer.text || '').trim().toLowerCase().slice(0, 40) };
    } else if (q.type === 'OPEN_ENDED') {
      answer = { text: (data.answer.text || '').trim().slice(0, 500) };
    }
    if (q.type === 'SHORT_ANSWER' && !answer.text) throw new AppError(400, 'Type an answer first');
    if ((q.type === 'WORD_CLOUD' || q.type === 'OPEN_ENDED') && !answer.text) throw new AppError(400, 'Type a response first');
    if ((q.type === 'QUIZ' || q.type === 'POLL') && (answer.selectedOptionIds || []).length === 0) throw new AppError(400, 'Select an answer first');
    if (q.type === 'TRUE_FALSE' && (answer.selectedOptionIds || []).length !== 1) throw new AppError(400, 'Select True or False');
    if (q.type === 'PUZZLE' && (answer.order || []).length !== q.options.length) throw new AppError(400, 'Arrange all items before submitting');

    const graded = gradeAnswer(q, answer, elapsedMs);
    const stored = (Array.isArray(participant.answers) ? participant.answers : []) as unknown as StoredAnswer[];
    const entry: StoredAnswer = {
      questionId: q.id,
      answer,
      isCorrect: graded.isCorrect,
      points: graded.points,
      maxPoints: graded.maxPoints,
      timeTakenMs: elapsedMs,
      answeredAt: new Date(now).toISOString(),
    };
    stored.push(entry);
    const nextIndex = participant.currentIndex + 1;
    const completed = nextIndex >= runtime.length;
    const newScore = participant.score + graded.points;

    await prisma.assignmentParticipant.update({
      where: { id: participant.id },
      data: {
        answers: stored as unknown as Prisma.InputJsonValue,
        score: newScore,
        currentIndex: nextIndex,
        status: completed ? ParticipantStatus.COMPLETED : ParticipantStatus.IN_PROGRESS,
        completedAt: completed ? new Date(now) : null,
      },
    });

    res.json({
      result: { isCorrect: graded.isCorrect, points: graded.points, maxPoints: graded.maxPoints },
      completed,
      score: newScore,
      maxScore: participant.maxScore,
      currentIndex: nextIndex,
      totalQuestions: runtime.length,
    });
  }),
);

/** Participant: finish early or when the overall timer runs out. */
router.post(
  '/participant/:token/complete',
  asyncHandler(async (req, res) => {
    const participant = await prisma.assignmentParticipant.findUnique({ where: { token: req.params.token } });
    if (!participant) throw new AppError(404, 'This assignment link is not valid');
    if (participant.status !== ParticipantStatus.COMPLETED) {
      await prisma.assignmentParticipant.update({
        where: { id: participant.id },
        data: { status: ParticipantStatus.COMPLETED, completedAt: new Date() },
      });
    }
    res.json({ ok: true, score: participant.score, maxScore: participant.maxScore });
  }),
);

export default router;
