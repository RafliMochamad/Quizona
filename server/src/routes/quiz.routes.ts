import { Router } from 'express';
import { Prisma, QuestionType, Visibility } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { AppError, asyncHandler } from '../utils/http';
import { quizInclude } from '../services/quizMapper';

const router = Router();

export const QUESTION_TIMES = [5, 10, 20, 30, 60, 90, 120];
export const QUESTION_POINTS = [0, 1000, 2000];
const QUESTION_TYPES = Object.values(QuestionType) as [QuestionType, ...QuestionType[]];
const CATEGORIES = ['General', 'Science', 'History', 'Geography', 'Technology', 'Arts & Literature', 'Math', 'Nature', 'Pop Culture', 'Language', 'Sports', 'Music', 'Movies'];

const optionSchema = z.object({
  id: z.string().optional(),
  text: z.string().max(300).default(''),
  imageUrl: z.string().max(600).nullable().optional(),
  isCorrect: z.boolean().default(false),
  order: z.number().int().default(0),
});

const questionSchema = z.object({
  id: z.string().optional(),
  type: z.enum(QUESTION_TYPES),
  text: z.string().max(1000).default(''),
  imageUrl: z.string().max(600).nullable().optional(),
  timeLimit: z.number().int().refine((v) => QUESTION_TIMES.includes(v), 'Time limit must be 5, 10, 20, 30, 60, 90 or 120 seconds').default(20),
  points: z.number().int().refine((v) => QUESTION_POINTS.includes(v), 'Points must be 0, 1000 or 2000').default(1000),
  explanation: z.string().max(1000).nullable().optional(),
  acceptedAnswers: z.array(z.string().max(200)).max(10).optional(),
  order: z.number().int().default(0),
  options: z.array(optionSchema).max(10).default([]),
});

const quizSchema = z.object({
  title: z.string().trim().max(120).default(''),
  description: z.string().max(1000).default(''),
  coverImage: z.string().max(600).nullable().optional(),
  category: z.string().max(60).default('General'),
  visibility: z.nativeEnum(Visibility).default(Visibility.PRIVATE),
  language: z.string().max(10).default('en'),
  theme: z.string().max(20).default('purple'),
  published: z.boolean().optional(),
  questions: z.array(questionSchema).max(100).optional(),
});

export type QuizInput = z.infer<typeof quizSchema>;

/** Returns human-readable problems that block publishing. */
export function validateForPublish(quiz: {
  title: string;
  questions: { type: QuestionType; text: string; acceptedAnswers?: unknown; options: { text: string; isCorrect: boolean }[] }[];
}): string[] {
  const errors: string[] = [];
  if (!quiz.title || quiz.title.trim().length < 3) errors.push('Quiz title must be at least 3 characters.');
  if (quiz.questions.length === 0) errors.push('Add at least one question.');
  quiz.questions.forEach((q, i) => {
    const n = i + 1;
    if (!q.text.trim()) errors.push(`Question ${n}: add question text.`);
    if (q.type === 'QUIZ') {
      const filled = q.options.filter((o) => o.text.trim());
      if (filled.length < 2) errors.push(`Question ${n}: add at least 2 answer options.`);
      if (!q.options.some((o) => o.isCorrect && o.text.trim())) errors.push(`Question ${n}: select a correct answer.`);
    }
    if (q.type === 'TRUE_FALSE') {
      if (q.options.length !== 2 || !q.options.every((o) => o.text.trim())) errors.push(`Question ${n}: True/False needs two options.`);
      if (q.options.filter((o) => o.isCorrect).length !== 1) errors.push(`Question ${n}: select whether True or False is correct.`);
    }
    if (q.type === 'POLL') {
      if (q.options.filter((o) => o.text.trim()).length < 2) errors.push(`Question ${n}: a poll needs at least 2 options.`);
    }
    if (q.type === 'PUZZLE') {
      if (q.options.filter((o) => o.text.trim()).length < 2) errors.push(`Question ${n}: a puzzle needs at least 2 items.`);
    }
    if (q.type === 'SHORT_ANSWER') {
      const accepted = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.filter((a) => String(a).trim()) : [];
      if (accepted.length === 0) errors.push(`Question ${n}: add at least one accepted answer.`);
    }
    if (q.type === 'SLIDE' && !q.text.trim()) errors.push(`Question ${n}: add slide content.`);
  });
  return errors;
}

function buildQuestionData(questions: z.infer<typeof questionSchema>[]) {
  return questions.map((q, index) => {
    const type = q.type;
    let options = q.options.filter((o) => o.text.trim().length > 0 || type === 'QUIZ' || type === 'TRUE_FALSE');
    if (type === 'TRUE_FALSE') {
      options = [
        { text: 'True', isCorrect: q.options[0]?.isCorrect ?? false, order: 0 },
        { text: 'False', isCorrect: q.options[1]?.isCorrect ?? false, order: 1 },
      ];
    }
    const isChoice = type === 'QUIZ' || type === 'TRUE_FALSE';
    return {
      order: index,
      type,
      text: q.text,
      imageUrl: q.imageUrl || null,
      timeLimit: q.timeLimit,
      points: type === 'POLL' || type === 'WORD_CLOUD' || type === 'OPEN_ENDED' || type === 'SLIDE' ? 0 : q.points,
      explanation: q.explanation || null,
      acceptedAnswers: type === 'SHORT_ANSWER' ? (q.acceptedAnswers || []).map((a) => a.trim()).filter(Boolean) : Prisma.JsonNull,
      options: {
        create: options.map((o, i) => ({
          text: o.text.trim(),
          imageUrl: o.imageUrl || null,
          isCorrect: isChoice ? !!o.isCorrect : false,
          order: type === 'PUZZLE' ? i : i,
        })),
      },
    };
  });
}

// ---------- Public discovery ----------
router.get(
  '/discover',
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const sort = String(req.query.sort || 'trending');
    const where: Prisma.QuizWhereInput = {
      visibility: Visibility.PUBLIC,
      published: true,
      ...(category && category !== 'All' ? { category } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
              { creator: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.QuizOrderByWithRelationInput[] =
      sort === 'popular'
        ? [{ playCount: 'desc' }, { createdAt: 'desc' }]
        : sort === 'recent'
          ? [{ createdAt: 'desc' }]
          : [{ sessions: { _count: 'desc' } }, { playCount: 'desc' }];

    const quizzes = await prisma.quiz.findMany({
      where,
      orderBy,
      take: 60,
      include: {
        creator: { select: { id: true, name: true, username: true, avatarUrl: true } },
        _count: { select: { questions: true, sessions: true } },
      },
    });
    res.json({ quizzes, categories: CATEGORIES });
  }),
);

// ---------- My library / dashboard list ----------
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const visibility = String(req.query.visibility || '').trim();
    const status = String(req.query.status || '').trim();
    const sort = String(req.query.sort || 'updated');
    const where: Prisma.QuizWhereInput = {
      creatorId: req.user!.id,
      ...(category && category !== 'All' ? { category } : {}),
      ...(visibility && visibility !== 'ALL' ? { visibility: visibility as Visibility } : {}),
      ...(status === 'published' ? { published: true } : status === 'draft' ? { published: false } : {}),
      ...(search
        ? { OR: [{ title: { contains: search, mode: 'insensitive' } }, { description: { contains: search, mode: 'insensitive' } }] }
        : {}),
    };
    const orderBy: Prisma.QuizOrderByWithRelationInput =
      sort === 'title' ? { title: 'asc' } : sort === 'created' ? { createdAt: 'desc' } : sort === 'oldest' ? { updatedAt: 'asc' } : { updatedAt: 'desc' };
    const quizzes = await prisma.quiz.findMany({
      where,
      orderBy,
      include: {
        creator: { select: { id: true, name: true, username: true } },
        _count: { select: { questions: true, sessions: true } },
      },
    });
    res.json({ quizzes, categories: CATEGORIES });
  }),
);

// ---------- Single quiz ----------
router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const quiz = await prisma.quiz.findUnique({ where: { id: req.params.id }, include: quizInclude });
    if (!quiz) throw new AppError(404, 'Quiz not found');
    const isOwner = req.user?.id === quiz.creatorId;
    if (!isOwner && !(quiz.visibility === Visibility.PUBLIC && quiz.published)) {
      throw new AppError(403, 'This quiz is private');
    }
    res.json({ quiz, isOwner });
  }),
);

// ---------- Create ----------
router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = quizSchema.parse(req.body || {});
    const quiz = await prisma.quiz.create({
      data: {
        title: data.title || 'Untitled quiz',
        description: data.description,
        coverImage: data.coverImage || null,
        category: data.category,
        visibility: data.visibility,
        language: data.language,
        theme: data.theme,
        published: false,
        creatorId: req.user!.id,
        questions: { create: buildQuestionData(data.questions || []) },
      },
      include: quizInclude,
    });
    res.status(201).json({ quiz });
  }),
);

// ---------- Update (full save) ----------
router.put(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = quizSchema.parse(req.body || {});
    const existing = await prisma.quiz.findUnique({ where: { id: req.params.id }, include: quizInclude });
    if (!existing) throw new AppError(404, 'Quiz not found');
    if (existing.creatorId !== req.user!.id) throw new AppError(403, 'You can only edit your own quizzes');

    const publish = data.published ?? existing.published;
    if (publish) {
      const errors = validateForPublish({
        title: data.title || existing.title,
        questions: (data.questions || existing.questions).map((q: any) => ({
          type: q.type,
          text: q.text,
          acceptedAnswers: q.acceptedAnswers,
          options: (q.options || []).map((o: any) => ({ text: o.text || '', isCorrect: !!o.isCorrect })),
        })),
      });
      if (errors.length) throw new AppError(400, errors[0]);
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id: existing.id },
        data: {
          title: data.title || 'Untitled quiz',
          description: data.description,
          coverImage: data.coverImage || null,
          category: data.category,
          visibility: data.visibility,
          language: data.language,
          theme: data.theme,
          published: publish,
        },
      });
      if (data.questions) {
        // Questions are replaced on save. Existing sessions keep their answers in reports.
        await tx.question.deleteMany({ where: { quizId: existing.id } });
        for (const q of buildQuestionData(data.questions)) {
          await tx.question.create({ data: { ...q, quizId: existing.id } });
        }
      }
      return tx.quiz.findUnique({ where: { id: existing.id }, include: quizInclude });
    });
    res.json({ quiz: updated });
  }),
);

router.post(
  '/:id/publish',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existing = await prisma.quiz.findUnique({ where: { id: req.params.id }, include: quizInclude });
    if (!existing) throw new AppError(404, 'Quiz not found');
    if (existing.creatorId !== req.user!.id) throw new AppError(403, 'You can only publish your own quizzes');
    const publish = req.body?.published !== false;
    if (publish) {
      const errors = validateForPublish({
        title: existing.title,
        questions: existing.questions.map((q) => ({
          type: q.type,
          text: q.text,
          acceptedAnswers: q.acceptedAnswers,
          options: q.options,
        })),
      });
      if (errors.length) throw new AppError(400, errors[0]);
    }
    const quiz = await prisma.quiz.update({ where: { id: existing.id }, data: { published: publish }, include: quizInclude });
    res.json({ quiz });
  }),
);

// ---------- Duplicate ----------
router.post(
  '/:id/duplicate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const source = await prisma.quiz.findUnique({ where: { id: req.params.id }, include: quizInclude });
    if (!source) throw new AppError(404, 'Quiz not found');
    if (source.creatorId !== req.user!.id && !(source.published && source.visibility === Visibility.PUBLIC)) {
      throw new AppError(403, 'You cannot duplicate this quiz');
    }
    const copy = await prisma.quiz.create({
      data: {
        title: `${source.title} (copy)`.slice(0, 120),
        description: source.description,
        coverImage: source.coverImage,
        category: source.category,
        language: source.language,
        theme: source.theme,
        visibility: Visibility.PRIVATE,
        published: false,
        creatorId: req.user!.id,
        questions: {
          create: source.questions.map((q, qi) => ({
            order: qi,
            type: q.type,
            text: q.text,
            imageUrl: q.imageUrl,
            timeLimit: q.timeLimit,
            points: q.points,
            explanation: q.explanation,
            acceptedAnswers: q.acceptedAnswers ?? Prisma.JsonNull,
            options: {
              create: q.options.map((o, oi) => ({ text: o.text, imageUrl: o.imageUrl, isCorrect: o.isCorrect, order: oi })),
            },
          })),
        },
      },
      include: quizInclude,
    });
    res.status(201).json({ quiz: copy });
  }),
);

// ---------- Delete ----------
router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existing = await prisma.quiz.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new AppError(404, 'Quiz not found');
    if (existing.creatorId !== req.user!.id) throw new AppError(403, 'You can only delete your own quizzes');
    await prisma.quiz.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);

export default router;
