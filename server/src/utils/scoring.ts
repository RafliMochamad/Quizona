import { QuestionType } from '@prisma/client';

export interface RuntimeOption {
  id: string;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
  order: number;
}

export interface RuntimeQuestion {
  id: string;
  order: number;
  type: QuestionType;
  text: string;
  imageUrl?: string | null;
  timeLimit: number;
  points: number;
  explanation?: string | null;
  acceptedAnswers: string[];
  options: RuntimeOption[];
}

export interface SubmittedAnswer {
  selectedOptionIds?: string[];
  text?: string;
  order?: string[];
}

export interface GradeResult {
  isCorrect: boolean | null;
  points: number;
  maxPoints: number;
}

/** Question types that can be graded automatically and award points. */
export const GRADABLE_TYPES: QuestionType[] = ['QUIZ', 'TRUE_FALSE', 'PUZZLE', 'SHORT_ANSWER'];

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Server-authoritative grading.
 * Base points come from the question (1000 standard, 2000 double, 0 no points).
 * A correct answer earns base points reduced linearly by up to 50% as time passes:
 *   points = round(base * (1 - 0.5 * elapsedMs / timeLimitMs))
 */
export function gradeAnswer(question: RuntimeQuestion, answer: SubmittedAnswer, elapsedMs: number): GradeResult {
  const limitMs = question.timeLimit * 1000;
  const base = GRADABLE_TYPES.includes(question.type) ? question.points : 0;
  const maxPoints = base;

  if (elapsedMs > limitMs + 250) {
    // Small network grace period; anything later is rejected as late.
    return { isCorrect: false, points: 0, maxPoints };
  }
  const clamped = Math.max(0, Math.min(elapsedMs, limitMs));

  let isCorrect: boolean | null;
  if (question.type === 'QUIZ' || question.type === 'TRUE_FALSE') {
    const correctIds = question.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
    const selected = [...new Set(answer.selectedOptionIds || [])].sort();
    isCorrect = correctIds.length > 0 && selected.length === correctIds.length && correctIds.every((id, i) => id === selected[i]);
  } else if (question.type === 'PUZZLE') {
    const expected = [...question.options].sort((a, b) => a.order - b.order).map((o) => o.id);
    const given = answer.order || [];
    isCorrect = expected.length > 1 && given.length === expected.length && expected.every((id, i) => id === given[i]);
  } else if (question.type === 'SHORT_ANSWER') {
    const accepted = question.acceptedAnswers.map(normalizeText).filter(Boolean);
    if (accepted.length === 0) {
      isCorrect = null; // no automatic validation configured
    } else {
      isCorrect = accepted.includes(normalizeText(answer.text || ''));
    }
  } else {
    // POLL, OPEN_ENDED, WORD_CLOUD, SLIDE never award points
    isCorrect = null;
  }

  if (isCorrect !== true || base <= 0) {
    return { isCorrect, points: 0, maxPoints };
  }
  const points = Math.max(0, Math.round(base * (1 - 0.5 * (clamped / limitMs))));
  return { isCorrect: true, points, maxPoints: base };
}

/** Max points a player could earn on a question (used for assignment progress and accuracy). */
export function maxPointsFor(question: Pick<RuntimeQuestion, 'type' | 'points'>): number {
  return GRADABLE_TYPES.includes(question.type) ? question.points : 0;
}
