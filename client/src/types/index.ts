export type Role = 'USER' | 'ADMIN';
export type Visibility = 'PUBLIC' | 'PRIVATE';
export type QuestionType =
  | 'QUIZ'
  | 'TRUE_FALSE'
  | 'POLL'
  | 'PUZZLE'
  | 'SHORT_ANSWER'
  | 'OPEN_ENDED'
  | 'WORD_CLOUD'
  | 'SLIDE';

export type GameStatus = 'LOBBY' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED';

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  avatarUrl?: string | null;
  bio?: string | null;
  role: Role;
  preferences?: {
    notifications?: { gameResults?: boolean; productUpdates?: boolean; assignments?: boolean };
    [key: string]: unknown;
  } | null;
  createdAt?: string;
}

export interface AnswerOption {
  id: string;
  questionId?: string;
  order: number;
  text: string;
  imageUrl?: string | null;
  isCorrect: boolean;
}

export interface Question {
  id: string;
  quizId?: string;
  order: number;
  type: QuestionType;
  text: string;
  imageUrl?: string | null;
  timeLimit: number;
  points: number;
  explanation?: string | null;
  acceptedAnswers?: string[] | null;
  options: AnswerOption[];
}

export interface CreatorLite {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string | null;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  coverImage?: string | null;
  category: string;
  visibility: Visibility;
  language: string;
  theme: string;
  published: boolean;
  playCount: number;
  creatorId?: string;
  creator?: CreatorLite;
  questions?: Question[];
  _count?: { questions: number; sessions?: number; reports?: number };
  createdAt: string;
  updatedAt: string;
}

export interface QuestionInput {
  id?: string;
  type: QuestionType;
  text: string;
  imageUrl?: string | null;
  timeLimit: number;
  points: number;
  explanation?: string | null;
  acceptedAnswers?: string[];
  order: number;
  options: { id?: string; text: string; imageUrl?: string | null; isCorrect: boolean; order: number }[];
}

export interface QuizInput {
  title: string;
  description: string;
  coverImage?: string | null;
  category: string;
  visibility: Visibility;
  language: string;
  theme: string;
  published?: boolean;
  questions?: QuestionInput[];
}

/** Public question sent to players during a game. No correctness flags. */
export interface PublicQuestion {
  id: string;
  order: number;
  type: QuestionType;
  text: string;
  imageUrl?: string | null;
  timeLimit: number;
  points: number;
  optionCount: number;
  options: { id: string; text: string; imageUrl?: string | null }[];
  acceptedAnswerCount: number;
  multi?: boolean;
}

export interface LobbyPlayer {
  id: string;
  nickname: string;
  avatar: string;
  connected: boolean;
  joinedAt?: number;
  score?: number;
}

export interface LeaderboardEntry {
  playerId: string;
  rank: number;
  previousRank?: number | null;
  rankChange: number;
  nickname: string;
  avatar: string;
  score: number;
  connected?: boolean;
}

export interface CorrectInfo {
  correctOptionIds: string[];
  correctOrder: string[];
  acceptedAnswers: string[];
  correctText: string;
  explanation: string | null;
}

export interface DistributionItem {
  optionId?: string;
  label: string;
  count: number;
  isCorrect?: boolean;
  playerId?: string;
}

export interface QuestionEndedPayload extends CorrectInfo {
  questionId: string;
  index: number;
  number: number;
  total: number;
  type: QuestionType;
  isLast: boolean;
  questionText: string;
  distribution: DistributionItem[];
  stats: { answered: number; correct: number; graded: number; totalPlayers: number };
  leaderboard: LeaderboardEntry[];
}

export interface AnswerResultPayload extends CorrectInfo {
  questionId: string;
  index: number;
  answered: boolean;
  yourAnswer: { selectedOptionIds?: string[]; text?: string; order?: string[] } | null;
  isCorrect: boolean | null;
  points: number;
  totalScore: number;
  rank: number | null;
  rankChange: number;
}

export interface GameCreatedPayload {
  sessionId: string;
  pin: string;
  quizId: string;
  quizTitle: string;
  theme?: string;
  coverImage?: string | null;
  questionCount: number;
  totalTimeSec: number;
  status: GameStatus;
  players: LobbyPlayer[];
  resumed?: boolean;
}

export interface PlayerSnapshot {
  sessionId: string;
  pin: string;
  quizTitle: string;
  status: GameStatus;
  currentIndex: number;
  total: number;
  question: PublicQuestion | null;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  remainingMs: number | null;
  serverTime: number;
  questionEnded: boolean;
  endedPayload: QuestionEndedPayload | null;
  myResult: {
    answered: boolean;
    isCorrect: boolean | null;
    points: number;
    correctInfo: CorrectInfo;
  } | null;
  answeredCurrent: boolean;
  player: { id: string; nickname: string; avatar: string; score: number; rank: number | null };
  leaderboard: LeaderboardEntry[];
}

export interface HostSnapshot {
  sessionId: string;
  pin: string;
  quizId: string;
  quizTitle: string;
  status: GameStatus;
  currentIndex: number;
  total: number;
  question: PublicQuestion | null;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  remainingMs: number | null;
  serverTime: number;
  questionEnded: boolean;
  endedPayload: QuestionEndedPayload | null;
  answeredCount: number;
  players: LobbyPlayer[];
}

export interface GameFinishedPayload {
  sessionId: string;
  leaderboard: LeaderboardEntry[];
  podium: LeaderboardEntry[];
  reportId: string | null;
  summary: { totalPlayers: number; averageScore: number; averageAccuracy: number } | null;
}

export interface SessionSummary {
  id: string;
  pin: string;
  quizId: string;
  status: GameStatus;
  createdAt: string;
  finishedAt?: string | null;
  quiz: { id: string; title: string; coverImage?: string | null; theme?: string };
  _count: { players: number };
  report?: { id: string; averageScore: number; averageAccuracy: number } | null;
}

export interface ReportListRow {
  id: string;
  sessionId: string;
  quizId: string;
  totalPlayers: number;
  averageScore: number;
  averageAccuracy: number;
  createdAt: string;
  quiz: { id: string; title: string; coverImage?: string | null; theme?: string; category?: string };
  session: { id: string; pin: string; createdAt: string; finishedAt?: string | null; startedAt?: string | null; _count: { players: number } };
}

export interface ReportPlayer {
  playerId: string;
  rank: number;
  nickname: string;
  avatar: string;
  score: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  ungraded: number;
  accuracy: number;
  avgResponseTimeMs: number;
}

export interface ReportQuestion {
  questionId: string;
  order: number;
  type: QuestionType;
  text: string;
  timeLimit: number;
  points: number;
  correctAnswerText: string;
  correctOptionIds: string[];
  correctOrder: string[];
  acceptedAnswers: string[];
  explanation: string | null;
  answered: number;
  correct: number;
  incorrect: number;
  ungraded: number;
  accuracy: number;
  avgResponseTimeMs: number;
  distribution: DistributionItem[];
}

export interface ReportPayload {
  quiz: { id: string; title: string };
  session: { id: string; pin: string; startedAt?: string | null; finishedAt?: string | null };
  summary: { totalPlayers: number; averageScore: number; averageAccuracy: number };
  leaderboard: LeaderboardEntry[];
  questions: ReportQuestion[];
  players: ReportPlayer[];
}

export interface AssignmentParticipant {
  id: string;
  nickname: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  score: number;
  maxScore: number;
  currentIndex: number;
  startedAt: string;
  completedAt?: string | null;
}

export interface Assignment {
  id: string;
  code: string;
  quizId: string;
  deadline?: string | null;
  timeLimitSec?: number | null;
  createdAt: string;
  quiz: { id: string; title: string; coverImage?: string | null; theme?: string; category?: string; _count?: { questions: number } };
  participants: AssignmentParticipant[];
}

export interface AssignmentReviewItem {
  questionId: string;
  order: number;
  type: QuestionType;
  text: string;
  explanation: string | null;
  yourAnswer: { selectedOptionIds?: string[]; text?: string; order?: string[] } | null;
  isCorrect: boolean | null;
  points: number;
  maxPoints: number;
  timeTakenMs: number;
  correctOptionIds: string[];
  correctOrder: string[];
  acceptedAnswers: string[];
  correctText: string;
  optionLabels: Record<string, string>;
}

export interface ParticipantState {
  code: string;
  quizTitle: string;
  hostName: string;
  deadline?: string | null;
  timeLimitSec?: number | null;
  closed: boolean;
  nickname: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  score: number;
  maxScore: number;
  currentIndex: number;
  totalQuestions: number;
  startedAt: string;
  completedAt?: string | null;
  question: PublicQuestion | null;
  timeLeftSec: number | null;
  review: AssignmentReviewItem[];
}

export interface DashboardData {
  stats: {
    totalQuizzes: number;
    totalGames: number;
    totalParticipants: number;
    averageScore: number;
    averageAccuracy: number;
    totalAssignments: number;
    totalReports: number;
  };
  recentQuizzes: Quiz[];
  recentSessions: SessionSummary[];
  activity: { type: 'quiz' | 'session'; id: string; title: string; at: string; meta: string }[];
}
