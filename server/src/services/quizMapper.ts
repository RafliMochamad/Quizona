import { Prisma } from '@prisma/client';
import { RuntimeQuestion } from '../utils/scoring';

export const quizInclude = {
  questions: {
    orderBy: { order: 'asc' as const },
    include: { options: { orderBy: { order: 'asc' as const } } },
  },
  creator: { select: { id: true, name: true, username: true, avatarUrl: true } },
  _count: { select: { questions: true, sessions: true, reports: true } },
};

export function toRuntimeQuestions(quiz: { questions: Prisma.QuestionGetPayload<{ include: { options: true } }>[] }): RuntimeQuestion[] {
  return [...quiz.questions]
    .sort((a, b) => a.order - b.order)
    .map((q) => ({
      id: q.id,
      order: q.order,
      type: q.type,
      text: q.text,
      imageUrl: q.imageUrl,
      timeLimit: q.timeLimit,
      points: q.points,
      explanation: q.explanation,
      acceptedAnswers: Array.isArray(q.acceptedAnswers) ? (q.acceptedAnswers as unknown[]).map(String) : [],
      options: [...q.options]
        .sort((a, b) => a.order - b.order)
        .map((o) => ({ id: o.id, text: o.text, imageUrl: o.imageUrl, isCorrect: o.isCorrect, order: o.order })),
    }));
}

/** Question payload sent to players: never includes correctness flags. */
export function publicQuestion(q: RuntimeQuestion) {
  return {
    id: q.id,
    order: q.order,
    type: q.type,
    text: q.text,
    imageUrl: q.imageUrl,
    timeLimit: q.timeLimit,
    points: q.points,
    optionCount: q.options.length,
    options: q.options.map((o) => ({ id: o.id, text: o.text, imageUrl: o.imageUrl })),
    acceptedAnswerCount: q.acceptedAnswers.length,
    multi: q.type === 'QUIZ' && q.options.filter((o) => o.isCorrect).length > 1,
  };
}

