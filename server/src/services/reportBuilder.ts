import { RuntimeQuestion } from '../utils/scoring';

export interface ReportAnswer {
  playerId: string;
  answer: { selectedOptionIds?: string[]; text?: string; order?: string[] };
  isCorrect: boolean | null;
  points: number;
  timeTakenMs: number;
}

export interface ReportInput {
  quiz: { id: string; title: string };
  session: { id: string; pin: string; startedAt: number | null; finishedAt: number | null };
  questions: RuntimeQuestion[];
  players: { id: string; nickname: string; avatar: string; score: number }[];
  answersByQuestion: Map<string, Map<string, ReportAnswer>>;
}

function distributionFor(q: RuntimeQuestion, answers: ReportAnswer[]) {
  if (q.type === 'QUIZ' || q.type === 'TRUE_FALSE' || q.type === 'POLL') {
    return q.options.map((o) => ({
      optionId: o.id,
      label: o.text,
      count: answers.filter((a) => (a.answer.selectedOptionIds || []).includes(o.id)).length,
      isCorrect: o.isCorrect,
    }));
  }
  if (q.type === 'PUZZLE') {
    const correct = answers.filter((a) => a.isCorrect === true).length;
    return [
      { label: 'Correct order', count: correct, isCorrect: true },
      { label: 'Wrong order', count: answers.length - correct, isCorrect: false },
    ];
  }
  const map = new Map<string, number>();
  for (const a of answers) {
    const t = (a.answer.text || '').trim();
    if (t) map.set(t, (map.get(t) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([label, count]) => ({ label, count }));
}

/** Builds the stored QuizReport payload from answers. Used by the demo seed. */
export function buildReportPayload(input: ReportInput) {
  const { quiz, session, questions, players, answersByQuestion } = input;
  const ordered = [...players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname));
  const leaderboard = ordered.map((p, i) => ({ playerId: p.id, rank: i + 1, rankChange: 0, nickname: p.nickname, avatar: p.avatar, score: p.score }));

  const questionStats = questions.map((q, index) => {
    const answers = [...(answersByQuestion.get(q.id)?.values() || [])];
    const correct = answers.filter((a) => a.isCorrect === true).length;
    const incorrect = answers.filter((a) => a.isCorrect === false).length;
    const graded = correct + incorrect;
    const correctOptionIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
    const correctOrder = q.type === 'PUZZLE' ? [...q.options].sort((a, b) => a.order - b.order).map((o) => o.id) : [];
    const acceptedAnswers = q.type === 'SHORT_ANSWER' ? q.acceptedAnswers : [];
    const correctAnswerText = q.options.filter((o) => o.isCorrect).map((o) => o.text).join(', ');
    return {
      questionId: q.id,
      order: index + 1,
      type: q.type,
      text: q.text,
      timeLimit: q.timeLimit,
      points: q.points,
      correctAnswerText: correctAnswerText || acceptedAnswers.join(' / ') || (q.type === 'PUZZLE' ? [...q.options].sort((a, b) => a.order - b.order).map((o) => o.text).join(' -> ') : ''),
      correctOptionIds,
      correctOrder,
      acceptedAnswers,
      explanation: q.explanation || null,
      answered: answers.length,
      correct,
      incorrect,
      ungraded: answers.length - graded,
      accuracy: graded > 0 ? Math.round((correct / graded) * 1000) / 10 : 0,
      avgResponseTimeMs: answers.length > 0 ? Math.round(answers.reduce((s, a) => s + a.timeTakenMs, 0) / answers.length) : 0,
      distribution: distributionFor(q, answers),
    };
  });

  const playerStats = ordered.map((p, i) => {
    let correct = 0;
    let incorrect = 0;
    let ungraded = 0;
    let timeSum = 0;
    let answered = 0;
    for (const q of questions) {
      const a = answersByQuestion.get(q.id)?.get(p.id);
      if (!a) continue;
      answered++;
      timeSum += a.timeTakenMs;
      if (a.isCorrect === true) correct++;
      else if (a.isCorrect === false) incorrect++;
      else ungraded++;
    }
    const graded = correct + incorrect;
    return {
      playerId: p.id,
      rank: i + 1,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      correct,
      incorrect,
      unanswered: questions.length - answered,
      ungraded,
      accuracy: graded > 0 ? Math.round((correct / graded) * 1000) / 10 : 0,
      avgResponseTimeMs: answered > 0 ? Math.round(timeSum / answered) : 0,
    };
  });

  const totalPlayers = players.length;
  const averageScore = totalPlayers > 0 ? Math.round((playerStats.reduce((s, p) => s + p.score, 0) / totalPlayers) * 10) / 10 : 0;
  const totalGraded = playerStats.reduce((s, p) => s + p.correct + p.incorrect, 0);
  const totalCorrect = playerStats.reduce((s, p) => s + p.correct, 0);
  const averageAccuracy = totalGraded > 0 ? Math.round((totalCorrect / totalGraded) * 1000) / 10 : 0;

  return {
    quiz,
    session: {
      id: session.id,
      pin: session.pin,
      startedAt: session.startedAt ? new Date(session.startedAt).toISOString() : null,
      finishedAt: session.finishedAt ? new Date(session.finishedAt).toISOString() : null,
    },
    summary: { totalPlayers, averageScore, averageAccuracy },
    leaderboard,
    questions: questionStats,
    players: playerStats,
  };
}
