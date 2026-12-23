import { GameStatus, Prisma, QuestionType } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { verifyToken } from '../middleware/auth';
import { publicQuestion, quizInclude, toRuntimeQuestions } from './quizMapper';
import { GRADABLE_TYPES, gradeAnswer, RuntimeQuestion, SubmittedAnswer } from '../utils/scoring';

export interface GamePlayer {
  id: string;
  nickname: string;
  avatar: string;
  score: number;
  connected: boolean;
  socketId: string | null;
  joinedAt: number;
  totalTimeMs: number;
}

interface RuntimeAnswer {
  playerId: string;
  questionId: string;
  answer: SubmittedAnswer;
  isCorrect: boolean | null;
  points: number;
  timeTakenMs: number;
}

interface GameState {
  sessionId: string;
  pin: string;
  quizId: string;
  quizTitle: string;
  hostId: string;
  status: GameStatus;
  currentIndex: number;
  questionStartedAt: number | null;
  questionEndsAt: number | null;
  remainingMs: number | null;
  questionEnded: boolean;
  questions: RuntimeQuestion[];
  players: Map<string, GamePlayer>;
  answers: Map<string, Map<string, RuntimeAnswer>>;
  prevRanks: Map<string, number>;
  lastEndedPayload: any | null;
  startedAt: number | null;
  finishedAt: number | null;
  tickTimer?: NodeJS.Timeout;
  endTimer?: NodeJS.Timeout;
  autoEndTimer?: NodeJS.Timeout;
}

const room = (pin: string) => `game:${pin}`;
const MAX_PLAYERS = 200;
const GRACE_MS = 250;

const answerSchema = z.object({
  questionId: z.string().optional(),
  answer: z
    .object({
      selectedOptionIds: z.array(z.string()).max(10).optional(),
      text: z.string().max(500).optional(),
      order: z.array(z.string()).max(10).optional(),
    })
    .default({}),
});

const joinSchema = z.object({
  pin: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit game PIN'),
  nickname: z
    .string()
    .trim()
    .min(1, 'Enter a nickname')
    .max(20, 'Nickname must be 20 characters or less')
    .regex(/^[\w .\-]+$/, 'Nickname can only use letters, numbers, spaces, . _ -'),
  avatar: z.string().max(20).optional(),
});

function sortedPlayers(state: GameState) {
  return [...state.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
}

function lobbyPayload(state: GameState) {
  return {
    sessionId: state.sessionId,
    pin: state.pin,
    status: state.status,
    players: sortedPlayers(state).map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatar: p.avatar,
      connected: p.connected,
      joinedAt: p.joinedAt,
    })),
    count: state.players.size,
  };
}

function computeRanks(state: GameState) {
  const ordered = [...state.players.values()].sort(
    (a, b) => b.score - a.score || a.totalTimeMs - b.totalTimeMs || a.nickname.localeCompare(b.nickname) || a.joinedAt - b.joinedAt,
  );
  return ordered.map((p, i) => {
    const rank = i + 1;
    const prev = state.prevRanks.get(p.id);
    return {
      playerId: p.id,
      rank,
      previousRank: prev ?? null,
      rankChange: prev ? prev - rank : 0,
      nickname: p.nickname,
      avatar: p.avatar,
      score: p.score,
      connected: p.connected,
    };
  });
}

function correctInfo(q: RuntimeQuestion) {
  return {
    correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
    correctOrder: q.type === 'PUZZLE' ? [...q.options].sort((a, b) => a.order - b.order).map((o) => o.id) : [],
    acceptedAnswers: q.type === 'SHORT_ANSWER' ? q.acceptedAnswers : [],
    correctText: q.options.filter((o) => o.isCorrect).map((o) => o.text).join(', '),
    explanation: q.explanation || null,
  };
}

function buildDistribution(q: RuntimeQuestion, answers: RuntimeAnswer[]) {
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
  if (q.type === 'SHORT_ANSWER') {
    const map = new Map<string, number>();
    for (const a of answers) {
      const t = (a.answer.text || '').trim();
      if (t) map.set(t, (map.get(t) || 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, count]) => ({ label, count }));
  }
  if (q.type === 'WORD_CLOUD') {
    const map = new Map<string, number>();
    for (const a of answers) {
      for (const word of (a.answer.text || '').toLowerCase().split(/[\s,]+/).filter((w) => w.length > 0 && w.length <= 40)) {
        map.set(word, (map.get(word) || 0) + 1);
      }
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([label, count]) => ({ label, count }));
  }
  if (q.type === 'OPEN_ENDED') {
    return answers.slice(0, 50).map((a) => ({ label: a.answer.text || '', count: 1, playerId: a.playerId }));
  }
  return [];
}

export class GameEngine {
  private io!: Server;
  private games = new Map<string, GameState>();

  init(io: Server) {
    this.io = io;
  }

  // ------------------------------------------------------------------ helpers
  private emitError(socket: Socket, message: string, code = 'GAME_ERROR') {
    socket.emit('game:error', { message, code });
  }

  private stateForHost(socket: Socket): GameState | null {
    const data = socket.data as { role?: string; sessionId?: string; userId?: string };
    if (data.role !== 'host' || !data.sessionId || !data.userId) return null;
    const state = this.games.get(data.sessionId);
    if (!state || state.hostId !== data.userId) return null;
    return state;
  }

  private stateForPlayer(socket: Socket): { state: GameState; player: GamePlayer; question: RuntimeQuestion | null } | null {
    const data = socket.data as { role?: string; sessionId?: string; playerId?: string };
    if (data.role !== 'player' || !data.sessionId || !data.playerId) return null;
    const state = this.games.get(data.sessionId);
    if (!state) return null;
    const player = state.players.get(data.playerId);
    if (!player) return null;
    return { state, player, question: state.currentIndex >= 0 ? state.questions[state.currentIndex] || null : null };
  }

  private clearTimers(state: GameState) {
    if (state.tickTimer) clearInterval(state.tickTimer);
    if (state.endTimer) clearTimeout(state.endTimer);
    if (state.autoEndTimer) clearTimeout(state.autoEndTimer);
    state.tickTimer = undefined;
    state.endTimer = undefined;
    state.autoEndTimer = undefined;
  }

  private startTimers(state: GameState) {
    this.clearTimers(state);
    state.tickTimer = setInterval(() => {
      if (state.status !== GameStatus.IN_PROGRESS || !state.questionEndsAt) return;
      this.io.to(room(state.pin)).emit('question:timer', {
        remainingMs: Math.max(0, state.questionEndsAt - Date.now()),
        serverTime: Date.now(),
      });
    }, 250);
    if (state.questionEndsAt) {
      const delay = Math.max(0, state.questionEndsAt - Date.now()) + 30;
      state.endTimer = setTimeout(() => {
        this.endQuestion(state).catch((err) => console.error('[game] endQuestion failed', err));
      }, delay);
    }
  }

  private async loadStateFromDb(sessionId: string): Promise<GameState | null> {
    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: {
        quiz: { include: quizInclude },
        players: true,
        answers: true,
      },
    });
    if (!session) return null;
    const state: GameState = {
      sessionId: session.id,
      pin: session.pin,
      quizId: session.quizId,
      quizTitle: session.quiz.title,
      hostId: session.hostId,
      status: session.status,
      currentIndex: session.currentQuestionIndex,
      questionStartedAt: session.questionStartedAt ? session.questionStartedAt.getTime() : null,
      questionEndsAt: session.questionEndsAt ? session.questionEndsAt.getTime() : null,
      remainingMs: session.remainingMs,
      questionEnded: false,
      questions: toRuntimeQuestions(session.quiz),
      players: new Map(
        session.players.map((p) => [
          p.id,
          {
            id: p.id,
            nickname: p.nickname,
            avatar: p.avatar,
            score: p.score,
            connected: false,
            socketId: null,
            joinedAt: p.joinedAt.getTime(),
            totalTimeMs: 0,
          } as GamePlayer,
        ]),
      ),
      answers: new Map(),
      prevRanks: new Map(),
      lastEndedPayload: null,
      startedAt: session.startedAt ? session.startedAt.getTime() : null,
      finishedAt: session.finishedAt ? session.finishedAt.getTime() : null,
    };
    for (const a of session.answers) {
      if (!state.answers.has(a.questionId)) state.answers.set(a.questionId, new Map());
      state.answers.get(a.questionId)!.set(a.playerId, {
        playerId: a.playerId,
        questionId: a.questionId,
        answer: a.answer as SubmittedAnswer,
        isCorrect: a.isCorrect,
        points: a.points,
        timeTakenMs: a.timeTakenMs,
      });
      const p = state.players.get(a.playerId);
      if (p) p.totalTimeMs += a.timeTakenMs;
    }
    this.games.set(state.sessionId, state);
    return state;
  }

  private async getState(sessionId: string): Promise<GameState | null> {
    return this.games.get(sessionId) || (await this.loadStateFromDb(sessionId));
  }

  private async generatePin(): Promise<string> {
    for (let attempt = 0; attempt < 30; attempt++) {
      const pin = String(Math.floor(100000 + Math.random() * 900000));
      const clash = await prisma.gameSession.findUnique({ where: { pin }, select: { id: true } });
      if (!clash) return pin;
    }
    throw new Error('Could not allocate a game PIN');
  }

  // ------------------------------------------------------------------ host lifecycle
  async hostCreate(socket: Socket, payload: { quizId?: string; token?: string }) {
    try {
      if (!payload?.quizId) return this.emitError(socket, 'Missing quiz');
      const token = payload.token || (socket.handshake.auth?.token as string | undefined);
      const auth = token ? verifyToken(token) : null;
      if (!auth) return this.emitError(socket, 'You must be logged in to host a game', 'UNAUTHORIZED');
      const quiz = await prisma.quiz.findUnique({ where: { id: payload.quizId }, include: quizInclude });
      if (!quiz) return this.emitError(socket, 'Quiz not found');
      if (quiz.creatorId !== auth.sub) return this.emitError(socket, 'You can only host your own quizzes', 'FORBIDDEN');
      if (quiz.questions.length === 0) return this.emitError(socket, 'Add at least one question before hosting');

      const pin = await this.generatePin();
      const session = await prisma.$transaction(async (tx) => {
        const created = await tx.gameSession.create({ data: { pin, quizId: quiz.id, hostId: auth.sub } });
        await tx.quiz.update({ where: { id: quiz.id }, data: { playCount: { increment: 1 } } });
        return created;
      });

      const state: GameState = {
        sessionId: session.id,
        pin,
        quizId: quiz.id,
        quizTitle: quiz.title,
        hostId: auth.sub,
        status: GameStatus.LOBBY,
        currentIndex: -1,
        questionStartedAt: null,
        questionEndsAt: null,
        remainingMs: null,
        questionEnded: false,
        questions: toRuntimeQuestions(quiz),
        players: new Map(),
        answers: new Map(),
        prevRanks: new Map(),
        lastEndedPayload: null,
        startedAt: null,
        finishedAt: null,
      };
      this.games.set(state.sessionId, state);
      socket.data = { role: 'host', sessionId: state.sessionId, userId: auth.sub };
      await socket.join(room(pin));
      socket.emit('game:created', {
        sessionId: state.sessionId,
        pin,
        quizId: quiz.id,
        quizTitle: quiz.title,
        theme: quiz.theme,
        coverImage: quiz.coverImage,
        questionCount: state.questions.length,
        totalTimeSec: state.questions.reduce((sum, q) => sum + q.timeLimit, 0),
        status: state.status,
        players: [],
      });
    } catch (err) {
      console.error('[game] host:create failed', err);
      this.emitError(socket, 'Could not create the game session');
    }
  }

  async hostRejoin(socket: Socket, payload: { sessionId?: string; token?: string }) {
    try {
      const token = payload?.token || (socket.handshake.auth?.token as string | undefined);
      const auth = token ? verifyToken(token) : null;
      if (!auth) return this.emitError(socket, 'You must be logged in', 'UNAUTHORIZED');
      if (!payload?.sessionId) return this.emitError(socket, 'Missing session');
      const session = await prisma.gameSession.findUnique({ where: { id: payload.sessionId } });
      if (!session || session.hostId !== auth.sub) return this.emitError(socket, 'Session not found', 'NOT_FOUND');

      if (session.status === GameStatus.FINISHED) {
        const report = await prisma.quizReport.findUnique({ where: { sessionId: session.id } });
        const payloadData = report?.payload as any;
        socket.data = { role: 'host', sessionId: session.id, userId: auth.sub };
        socket.emit('game:finished', {
          sessionId: session.id,
          leaderboard: payloadData?.leaderboard || [],
          podium: (payloadData?.leaderboard || []).slice(0, 3),
          reportId: report?.id || null,
          summary: payloadData?.summary || null,
        });
        return;
      }

      const state = await this.getState(session.id);
      if (!state) return this.emitError(socket, 'Session not found', 'NOT_FOUND');
      socket.data = { role: 'host', sessionId: state.sessionId, userId: auth.sub };
      await socket.join(room(state.pin));

      if (state.status === GameStatus.LOBBY) {
        socket.emit('game:created', {
          sessionId: state.sessionId,
          pin: state.pin,
          quizId: state.quizId,
          quizTitle: state.quizTitle,
          questionCount: state.questions.length,
          totalTimeSec: state.questions.reduce((sum, q) => sum + q.timeLimit, 0),
          status: state.status,
          players: [],
          resumed: true,
        });
        this.io.to(room(state.pin)).emit('lobby:updated', lobbyPayload(state));
        return;
      }

      // Resume an active game; restart timers if needed.
      const q = state.questions[state.currentIndex];
      if (state.status === GameStatus.IN_PROGRESS && state.questionEndsAt && !state.questionEnded) {
        if (q && q.type !== 'SLIDE' && Date.now() >= state.questionEndsAt) {
          await this.endQuestion(state);
        } else {
          this.startTimers(state);
        }
      }
      socket.emit('game:resumed-state', this.snapshot(state));
    } catch (err) {
      console.error('[game] host:rejoin failed', err);
      this.emitError(socket, 'Could not resume the game session');
    }
  }

  private snapshot(state: GameState) {
    const q = state.currentIndex >= 0 ? state.questions[state.currentIndex] : null;
    return {
      sessionId: state.sessionId,
      pin: state.pin,
      quizId: state.quizId,
      quizTitle: state.quizTitle,
      status: state.status,
      currentIndex: state.currentIndex,
      total: state.questions.length,
      question: q && !state.questionEnded ? publicQuestion(q) : null,
      questionStartedAt: state.questionStartedAt,
      questionEndsAt: state.questionEndsAt,
      remainingMs: state.status === GameStatus.PAUSED ? state.remainingMs : state.questionEndsAt ? Math.max(0, state.questionEndsAt - Date.now()) : null,
      serverTime: Date.now(),
      questionEnded: state.questionEnded,
      endedPayload: state.lastEndedPayload,
      answeredCount: q ? state.answers.get(q.id)?.size || 0 : 0,
      players: sortedPlayers(state).map((p) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar, score: p.score, connected: p.connected })),
    };
  }

  // ------------------------------------------------------------------ player lifecycle
  async checkPin(pin: string) {
    if (!/^\d{6}$/.test(pin)) return { exists: false, message: 'Enter a valid 6-digit PIN' };
    const session = await prisma.gameSession.findUnique({
      where: { pin },
      select: { status: true, quiz: { select: { title: true } }, _count: { select: { players: true } } },
    });
    if (!session) return { exists: false, message: 'No game found with that PIN' };
    if (session.status === GameStatus.FINISHED) return { exists: false, message: 'This game has already finished' };
    return {
      exists: true,
      status: session.status,
      quizTitle: session.quiz.title,
      playerCount: session._count.players,
      started: session.status !== GameStatus.LOBBY,
    };
  }

  async playerJoin(socket: Socket, payload: unknown) {
    try {
      const parsed = joinSchema.safeParse(payload);
      if (!parsed.success) return this.emitError(socket, parsed.error.errors[0]?.message || 'Invalid join details', 'VALIDATION');
      const { pin, nickname: rawNickname } = parsed.data;
      const avatar = parsed.data.avatar || 'fox';

      let session = await prisma.gameSession.findUnique({ where: { pin }, include: { quiz: { include: quizInclude } } });
      if (!session) return this.emitError(socket, 'No game found with that PIN', 'NOT_FOUND');
      if (session.status === GameStatus.FINISHED) return this.emitError(socket, 'This game has already finished', 'FINISHED');
      if (session.status !== GameStatus.LOBBY) return this.emitError(socket, 'This game has already started', 'STARTED');

      let state = this.games.get(session.id);
      if (!state) state = (await this.loadStateFromDb(session.id)) || undefined;
      if (!state) return this.emitError(socket, 'Game session is not available', 'NOT_FOUND');

      if (state.players.size >= MAX_PLAYERS) return this.emitError(socket, 'This game is full', 'FULL');

      const nickname = rawNickname.replace(/\s+/g, ' ').trim();
      const duplicate = await prisma.player.findFirst({
        where: { sessionId: session.id, nickname: { equals: nickname, mode: 'insensitive' } },
        select: { id: true },
      });
      if (duplicate) return this.emitError(socket, 'That nickname is already taken. Pick another one.', 'NICKNAME_TAKEN');

      const player = await prisma.player.create({ data: { sessionId: session.id, nickname, avatar, socketId: socket.id } });
      const gp: GamePlayer = {
        id: player.id,
        nickname: player.nickname,
        avatar: player.avatar,
        score: 0,
        connected: true,
        socketId: socket.id,
        joinedAt: player.joinedAt.getTime(),
        totalTimeMs: 0,
      };
      state.players.set(gp.id, gp);
      socket.data = { role: 'player', sessionId: state.sessionId, playerId: gp.id };
      await socket.join(room(state.pin));

      socket.emit('player:joined', {
        sessionId: state.sessionId,
        pin: state.pin,
        playerId: gp.id,
        nickname: gp.nickname,
        avatar: gp.avatar,
        quizTitle: state.quizTitle,
        status: state.status,
      });
      socket.to(room(state.pin)).emit('player:joined', { playerId: gp.id, nickname: gp.nickname, avatar: gp.avatar });
      this.io.to(room(state.pin)).emit('lobby:updated', lobbyPayload(state));
    } catch (err) {
      console.error('[game] player:join failed', err);
      this.emitError(socket, 'Could not join the game');
    }
  }

  async playerRejoin(socket: Socket, payload: { sessionId?: string; playerId?: string }) {
    try {
      if (!payload?.sessionId || !payload?.playerId) return this.emitError(socket, 'Missing player session');
      const player = await prisma.player.findUnique({ where: { id: payload.playerId } });
      if (!player || player.sessionId !== payload.sessionId) return this.emitError(socket, 'Player session not found', 'NOT_FOUND');
      const state = await this.getState(payload.sessionId);
      if (!state) return this.emitError(socket, 'Game session not found', 'NOT_FOUND');
      let gp = state.players.get(player.id);
      if (!gp) {
        const fresh = await prisma.player.findUnique({ where: { id: player.id } });
        gp = {
          id: player.id,
          nickname: fresh?.nickname || player.nickname,
          avatar: player.avatar,
          score: fresh?.score ?? 0,
          connected: true,
          socketId: socket.id,
          joinedAt: player.joinedAt.getTime(),
          totalTimeMs: 0,
        };
        state.players.set(gp.id, gp);
      }
      gp.connected = true;
      gp.socketId = socket.id;
      if (gp.score !== player.score && state.status === GameStatus.FINISHED) gp.score = player.score;
      await prisma.player.update({ where: { id: gp.id }, data: { connected: true, socketId: socket.id } }).catch(() => undefined);
      socket.data = { role: 'player', sessionId: state.sessionId, playerId: gp.id };
      await socket.join(room(state.pin));

      const snapshot = this.buildPlayerSnapshot(state, gp);
      socket.emit('game:state', snapshot);
      if (state.status === GameStatus.LOBBY) {
        this.io.to(room(state.pin)).emit('lobby:updated', lobbyPayload(state));
      } else {
        socket.to(room(state.pin)).emit('presence:updated', { players: sortedPlayers(state).map((p) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar, connected: p.connected })) });
      }
    } catch (err) {
      console.error('[game] player:rejoin failed', err);
      this.emitError(socket, 'Could not reconnect to the game');
    }
  }

  private buildPlayerSnapshot(state: GameState, player: GamePlayer) {
    const q = state.currentIndex >= 0 ? state.questions[state.currentIndex] : null;
    const ranks = computeRanks(state);
    const mine = ranks.find((r) => r.playerId === player.id);
    let myResult: any = null;
    if (q && state.questionEnded) {
      const mineAnswer = state.answers.get(q.id)?.get(player.id);
      myResult = {
        answered: !!mineAnswer,
        isCorrect: mineAnswer?.isCorrect ?? null,
        points: mineAnswer?.points ?? 0,
        correctInfo: correctInfo(q),
      };
    }
    return {
      sessionId: state.sessionId,
      pin: state.pin,
      quizTitle: state.quizTitle,
      status: state.status,
      currentIndex: state.currentIndex,
      total: state.questions.length,
      question: q && !state.questionEnded ? publicQuestion(q) : null,
      questionStartedAt: state.questionStartedAt,
      questionEndsAt: state.questionEndsAt,
      remainingMs: state.status === GameStatus.PAUSED ? state.remainingMs : state.questionEndsAt ? Math.max(0, state.questionEndsAt - Date.now()) : null,
      serverTime: Date.now(),
      questionEnded: state.questionEnded,
      endedPayload: state.lastEndedPayload,
      myResult,
      answeredCurrent: q ? !!state.answers.get(q.id)?.get(player.id) : false,
      player: { id: player.id, nickname: player.nickname, avatar: player.avatar, score: player.score, rank: mine?.rank ?? null },
      leaderboard: ranks.slice(0, 5),
    };
  }

  // ------------------------------------------------------------------ host controls
  async start(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can start the game', 'FORBIDDEN');
    if (state.status !== GameStatus.LOBBY) return this.emitError(socket, 'The game has already started');
    if (state.questions.length === 0) return this.emitError(socket, 'This quiz has no questions');
    state.status = GameStatus.IN_PROGRESS;
    state.startedAt = Date.now();
    await prisma.gameSession.update({
      where: { id: state.sessionId },
      data: { status: GameStatus.IN_PROGRESS, startedAt: new Date(state.startedAt) },
    });
    this.io.to(room(state.pin)).emit('game:started', { sessionId: state.sessionId, total: state.questions.length, startedAt: state.startedAt });
    await this.startQuestion(state, 0);
  }

  private async startQuestion(state: GameState, index: number) {
    const q = state.questions[index];
    if (!q) return this.finishGame(state);
    this.clearTimers(state);
    const now = Date.now();
    state.status = GameStatus.IN_PROGRESS;
    state.currentIndex = index;
    state.questionStartedAt = now;
    state.questionEndsAt = now + q.timeLimit * 1000;
    state.remainingMs = null;
    state.questionEnded = false;
    state.lastEndedPayload = null;
    if (!state.answers.has(q.id)) state.answers.set(q.id, new Map());

    await prisma.gameSession.update({
      where: { id: state.sessionId },
      data: {
        status: GameStatus.IN_PROGRESS,
        currentQuestionIndex: index,
        questionStartedAt: new Date(now),
        questionEndsAt: new Date(state.questionEndsAt),
        remainingMs: null,
      },
    });

    this.io.to(room(state.pin)).emit('question:started', {
      index,
      number: index + 1,
      total: state.questions.length,
      question: publicQuestion(q),
      questionStartedAt: now,
      questionEndsAt: state.questionEndsAt,
      serverTime: now,
    });
    this.startTimers(state);
  }

  async pause(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can pause the game', 'FORBIDDEN');
    if (state.status !== GameStatus.IN_PROGRESS || state.questionEnded || !state.questionEndsAt) {
      return this.emitError(socket, 'There is no active question to pause');
    }
    const now = Date.now();
    state.remainingMs = Math.max(0, state.questionEndsAt - now);
    state.status = GameStatus.PAUSED;
    state.questionEndsAt = null;
    this.clearTimers(state);
    await prisma.gameSession.update({
      where: { id: state.sessionId },
      data: { status: GameStatus.PAUSED, questionEndsAt: null, remainingMs: state.remainingMs },
    });
    this.io.to(room(state.pin)).emit('game:paused', { remainingMs: state.remainingMs, serverTime: now });
  }

  async resume(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can resume the game', 'FORBIDDEN');
    if (state.status !== GameStatus.PAUSED || state.questionEnded) return this.emitError(socket, 'The game is not paused');
    const now = Date.now();
    state.questionEndsAt = now + (state.remainingMs ?? 0);
    state.remainingMs = null;
    state.status = GameStatus.IN_PROGRESS;
    await prisma.gameSession.update({
      where: { id: state.sessionId },
      data: { status: GameStatus.IN_PROGRESS, questionEndsAt: new Date(state.questionEndsAt), remainingMs: null },
    });
    this.io.to(room(state.pin)).emit('game:resumed', { questionEndsAt: state.questionEndsAt, serverTime: now });
    this.startTimers(state);
  }

  async hostEndQuestion(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can end the question', 'FORBIDDEN');
    if (state.currentIndex < 0 || state.questionEnded) return;
    await this.endQuestion(state);
  }

  async nextQuestion(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can continue the game', 'FORBIDDEN');
    if (state.status === GameStatus.FINISHED) return;
    if (!state.questionEnded) return this.emitError(socket, 'Wait for the current question to end');
    if (state.currentIndex + 1 < state.questions.length) {
      await this.startQuestion(state, state.currentIndex + 1);
    } else {
      await this.finishGame(state);
    }
  }

  async finishByHost(socket: Socket) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can end the game', 'FORBIDDEN');
    if (state.status === GameStatus.FINISHED) return;
    if (state.currentIndex >= 0 && !state.questionEnded) {
      await this.endQuestion(state, true);
    }
    await this.finishGame(state);
  }

  async removePlayer(socket: Socket, playerId: string) {
    const state = this.stateForHost(socket);
    if (!state) return this.emitError(socket, 'Only the host can remove players', 'FORBIDDEN');
    if (state.status !== GameStatus.LOBBY) return this.emitError(socket, 'Players can only be removed in the lobby');
    const player = state.players.get(playerId);
    if (!player) return;
    if (player.socketId) {
      this.io.to(player.socketId).emit('player:removed', { message: 'The host removed you from the lobby' });
      const s = this.io.sockets.sockets.get(player.socketId);
      if (s) {
        s.leave(room(state.pin));
        s.data = {};
      }
    }
    state.players.delete(playerId);
    await prisma.player.delete({ where: { id: playerId } }).catch(() => undefined);
    this.io.to(room(state.pin)).emit('lobby:updated', lobbyPayload(state));
  }

  // ------------------------------------------------------------------ answers
  async submitAnswer(socket: Socket, payload: unknown) {
    // Simple per-socket rate limit
    const now = Date.now();
    const data = socket.data as { role?: string; recent?: number[] };
    data.recent = (data.recent || []).filter((t) => now - t < 1000);
    if (data.recent.length >= 8) return this.emitError(socket, 'Slow down and try again', 'RATE_LIMIT');
    data.recent.push(now);

    const ctx = this.stateForPlayer(socket);
    if (!ctx) return this.emitError(socket, 'You are not in an active game', 'NOT_FOUND');
    const { state, player } = ctx;
    const parsed = answerSchema.safeParse(payload);
    if (!parsed.success) return this.emitError(socket, 'Invalid answer', 'VALIDATION');

    if (state.status === GameStatus.PAUSED) return socket.emit('answer:received', { received: false, reason: 'paused' });
    if (state.status !== GameStatus.IN_PROGRESS || state.questionEnded || !state.questionStartedAt || !state.questionEndsAt) {
      return socket.emit('answer:received', { received: false, reason: 'closed' });
    }
    const q = state.questions[state.currentIndex];
    if (!q || q.type === 'SLIDE') return socket.emit('answer:received', { received: false, reason: 'closed' });
    if (parsed.data.questionId && parsed.data.questionId !== q.id) {
      return socket.emit('answer:received', { received: false, reason: 'closed' });
    }

    const qAnswers = state.answers.get(q.id) || new Map<string, RuntimeAnswer>();
    if (qAnswers.has(player.id)) return socket.emit('answer:received', { received: false, reason: 'duplicate' });

    const elapsed = now - state.questionStartedAt;
    if (elapsed > q.timeLimit * 1000 + GRACE_MS) {
      return socket.emit('answer:received', { received: false, reason: 'late' });
    }

    const answer = this.sanitizeAnswer(q, parsed.data.answer);
    const graded = gradeAnswer(q, answer, elapsed);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.playerAnswer.create({
          data: {
            playerId: player.id,
            sessionId: state.sessionId,
            questionId: q.id,
            answer: answer as Prisma.InputJsonValue,
            isCorrect: graded.isCorrect,
            points: graded.points,
            timeTakenMs: Math.max(0, Math.round(elapsed)),
          },
        });
        if (graded.points > 0) {
          await tx.player.update({ where: { id: player.id }, data: { score: { increment: graded.points } } });
        }
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return socket.emit('answer:received', { received: false, reason: 'duplicate' });
      }
      console.error('[game] failed to save answer', err);
      return this.emitError(socket, 'Could not save your answer');
    }

    const runtime: RuntimeAnswer = {
      playerId: player.id,
      questionId: q.id,
      answer,
      isCorrect: graded.isCorrect,
      points: graded.points,
      timeTakenMs: Math.max(0, Math.round(elapsed)),
    };
    qAnswers.set(player.id, runtime);
    state.answers.set(q.id, qAnswers);
    player.score += graded.points;
    player.totalTimeMs += runtime.timeTakenMs;

    socket.emit('answer:received', { received: true, questionId: q.id });

    const distribution = buildDistribution(q, [...qAnswers.values()]);
    this.io.to(room(state.pin)).emit('answer:received', {
      questionId: q.id,
      answeredCount: qAnswers.size,
      totalPlayers: state.players.size,
      distribution,
    });

    // Auto-close the question when every player has answered (not for free-text types).
    const autoCloseTypes: QuestionType[] = ['QUIZ', 'TRUE_FALSE', 'POLL', 'PUZZLE', 'SHORT_ANSWER'];
    if (autoCloseTypes.includes(q.type) && qAnswers.size >= state.players.size && !state.questionEnded) {
      if (state.autoEndTimer) clearTimeout(state.autoEndTimer);
      state.autoEndTimer = setTimeout(() => {
        this.endQuestion(state).catch((err) => console.error('[game] auto end failed', err));
      }, 700);
    }
  }

  /** Only keep the answer parts that make sense for the question type. */
  private sanitizeAnswer(q: RuntimeQuestion, input: SubmittedAnswer): SubmittedAnswer {
    if (q.type === 'QUIZ' || q.type === 'TRUE_FALSE' || q.type === 'POLL') {
      const valid = new Set(q.options.map((o) => o.id));
      const selected = (input.selectedOptionIds || []).filter((id) => valid.has(id));
      const ids = q.type === 'QUIZ' ? [...new Set(selected)].slice(0, 6) : selected.slice(0, 1);
      return { selectedOptionIds: ids };
    }
    if (q.type === 'PUZZLE') {
      const valid = new Set(q.options.map((o) => o.id));
      return { order: (input.order || []).filter((id) => valid.has(id)).slice(0, 10) };
    }
    if (q.type === 'SHORT_ANSWER') {
      return { text: (input.text || '').trim().slice(0, 120) };
    }
    if (q.type === 'WORD_CLOUD') {
      return { text: (input.text || '').trim().toLowerCase().slice(0, 40) };
    }
    if (q.type === 'OPEN_ENDED') {
      return { text: (input.text || '').trim().slice(0, 500) };
    }
    return {};
  }

  // ------------------------------------------------------------------ question end + leaderboard
  private async endQuestion(state: GameState, silent = false) {
    if (state.questionEnded) return;
    const q = state.questions[state.currentIndex];
    if (!q) return;
    this.clearTimers(state);
    state.questionEnded = true;
    state.questionEndsAt = null;
    state.remainingMs = null;

    const qAnswers = state.answers.get(q.id) || new Map<string, RuntimeAnswer>();
    state.answers.set(q.id, qAnswers);
    const ranks = computeRanks(state);
    const top = ranks.slice(0, 5);
    const info = correctInfo(q);
    const distribution = buildDistribution(q, [...qAnswers.values()]);
    const correctCount = [...qAnswers.values()].filter((a) => a.isCorrect === true).length;
    const gradedCount = [...qAnswers.values()].filter((a) => a.isCorrect !== null).length;

    await prisma.gameSession
      .update({ where: { id: state.sessionId }, data: { questionEndsAt: null, remainingMs: null } })
      .catch(() => undefined);

    // Personalized result for each player who answered.
    for (const p of state.players.values()) {
      if (!p.socketId) continue;
      const mine = qAnswers.get(p.id);
      const myRank = ranks.find((r) => r.playerId === p.id);
      this.io.to(p.socketId).emit('answer:result', {
        questionId: q.id,
        index: state.currentIndex,
        answered: !!mine,
        yourAnswer: mine?.answer || null,
        isCorrect: mine?.isCorrect ?? null,
        points: mine?.points ?? 0,
        totalScore: p.score,
        rank: myRank?.rank ?? null,
        rankChange: myRank?.rankChange ?? 0,
        ...info,
      });
    }

    const payload = {
      questionId: q.id,
      index: state.currentIndex,
      number: state.currentIndex + 1,
      total: state.questions.length,
      type: q.type,
      isLast: state.currentIndex === state.questions.length - 1,
      ...info,
      questionText: q.text,
      distribution,
      stats: { answered: qAnswers.size, correct: correctCount, graded: gradedCount, totalPlayers: state.players.size },
      leaderboard: top,
    };
    state.lastEndedPayload = payload;
    state.prevRanks = new Map(ranks.map((r) => [r.playerId, r.rank]));

    if (!silent) {
      this.io.to(room(state.pin)).emit('question:ended', payload);
      this.io.to(room(state.pin)).emit('leaderboard:updated', { leaderboard: top, totalPlayers: state.players.size });
    }
  }

  // ------------------------------------------------------------------ finish + report
  private async finishGame(state: GameState) {
    if (state.status === GameStatus.FINISHED) return;
    this.clearTimers(state);
    state.status = GameStatus.FINISHED;
    state.finishedAt = Date.now();
    state.questionEnded = true;
    state.questionEndsAt = null;

    const ranks = computeRanks(state);
    const leaderboard = ranks.map((r) => ({
      playerId: r.playerId,
      rank: r.rank,
      rankChange: r.rankChange,
      nickname: r.nickname,
      avatar: r.avatar,
      score: r.score,
    }));

    const questionStats = state.questions.map((q, index) => {
      const answers = [...(state.answers.get(q.id)?.values() || [])];
      const correct = answers.filter((a) => a.isCorrect === true).length;
      const incorrect = answers.filter((a) => a.isCorrect === false).length;
      const graded = correct + incorrect;
      const info = correctInfo(q);
      return {
        questionId: q.id,
        order: index + 1,
        type: q.type,
        text: q.text,
        timeLimit: q.timeLimit,
        points: q.points,
        correctAnswerText: info.correctText || (info.acceptedAnswers || []).join(' / ') || '',
        correctOptionIds: info.correctOptionIds,
        correctOrder: info.correctOrder,
        acceptedAnswers: info.acceptedAnswers,
        explanation: info.explanation,
        answered: answers.length,
        correct,
        incorrect,
        ungraded: answers.length - graded,
        accuracy: graded > 0 ? Math.round((correct / graded) * 1000) / 10 : 0,
        avgResponseTimeMs: answers.length > 0 ? Math.round(answers.reduce((s, a) => s + a.timeTakenMs, 0) / answers.length) : 0,
        distribution: buildDistribution(q, answers),
      };
    });

    const playerStats = ranks.map((r) => {
      const player = state.players.get(r.playerId)!;
      let correct = 0;
      let incorrect = 0;
      let ungraded = 0;
      let timeSum = 0;
      let answered = 0;
      for (const q of state.questions) {
        const a = state.answers.get(q.id)?.get(player.id);
        if (!a) continue;
        answered++;
        timeSum += a.timeTakenMs;
        if (a.isCorrect === true) correct++;
        else if (a.isCorrect === false) incorrect++;
        else ungraded++;
      }
      const graded = correct + incorrect;
      return {
        playerId: player.id,
        rank: r.rank,
        nickname: player.nickname,
        avatar: player.avatar,
        score: player.score,
        correct,
        incorrect,
        unanswered: state.questions.length - answered,
        ungraded,
        accuracy: graded > 0 ? Math.round((correct / graded) * 1000) / 10 : 0,
        avgResponseTimeMs: answered > 0 ? Math.round(timeSum / answered) : 0,
      };
    });

    const totalPlayers = state.players.size;
    const averageScore = totalPlayers > 0 ? Math.round((playerStats.reduce((s, p) => s + p.score, 0) / totalPlayers) * 10) / 10 : 0;
    const totalGraded = playerStats.reduce((s, p) => s + p.correct + p.incorrect, 0);
    const totalCorrect = playerStats.reduce((s, p) => s + p.correct, 0);
    const averageAccuracy = totalGraded > 0 ? Math.round((totalCorrect / totalGraded) * 1000) / 10 : 0;

    const summary = { totalPlayers, averageScore, averageAccuracy };
    const payload = {
      quiz: { id: state.quizId, title: state.quizTitle },
      session: { id: state.sessionId, pin: state.pin, startedAt: state.startedAt, finishedAt: state.finishedAt },
      summary,
      leaderboard,
      questions: questionStats,
      players: playerStats,
    };

    let reportId: string | null = null;
    try {
      const report = await prisma.$transaction(async (tx) => {
        await tx.gameSession.update({
          where: { id: state.sessionId },
          data: { status: GameStatus.FINISHED, finishedAt: new Date(state.finishedAt!), questionEndsAt: null, remainingMs: null },
        });
        for (const p of state.players.values()) {
          await tx.player.update({ where: { id: p.id }, data: { score: p.score, connected: p.connected } }).catch(() => undefined);
        }
        return tx.quizReport.upsert({
          where: { sessionId: state.sessionId },
          create: {
            sessionId: state.sessionId,
            quizId: state.quizId,
            hostId: state.hostId,
            totalPlayers,
            averageScore,
            averageAccuracy,
            payload: payload as unknown as Prisma.InputJsonValue,
          },
          update: {
            totalPlayers,
            averageScore,
            averageAccuracy,
            payload: payload as unknown as Prisma.InputJsonValue,
          },
        });
      });
      reportId = report.id;
    } catch (err) {
      console.error('[game] failed to save report', err);
    }

    this.io.to(room(state.pin)).emit('game:finished', {
      sessionId: state.sessionId,
      leaderboard,
      podium: leaderboard.slice(0, 3),
      reportId,
      summary,
    });

    // Free memory after the game is finished.
    setTimeout(() => this.games.delete(state.sessionId), 60_000);
  }

  // ------------------------------------------------------------------ disconnect
  async disconnect(socket: Socket) {
    const data = socket.data as { role?: string; sessionId?: string; playerId?: string };
    if (!data?.sessionId) return;
    const state = this.games.get(data.sessionId);
    if (!state) return;
    if (data.role === 'player' && data.playerId) {
      const p = state.players.get(data.playerId);
      if (p && p.socketId === socket.id) {
        p.connected = false;
        p.socketId = null;
        await prisma.player.update({ where: { id: p.id }, data: { connected: false, socketId: null } }).catch(() => undefined);
        if (state.status === GameStatus.LOBBY) {
          this.io.to(room(state.pin)).emit('lobby:updated', lobbyPayload(state));
        } else if (state.status !== GameStatus.FINISHED) {
          socket.to(room(state.pin)).emit('presence:updated', {
            players: sortedPlayers(state).map((x) => ({ id: x.id, nickname: x.nickname, avatar: x.avatar, connected: x.connected })),
          });
        }
      }
    }
    if (data.role === 'host') {
      // Game keeps running on the server; the host can rejoin.
    }
  }

  /** Remove finished/abandoned sessions from memory periodically. */
  cleanup() {
    const cutoff = Date.now() - 6 * 60 * 60 * 1000;
    for (const [id, state] of this.games) {
      const last = state.finishedAt || state.startedAt || 0;
      if (state.status === GameStatus.FINISHED && last && last < cutoff) this.games.delete(id);
    }
  }
}

export const gameEngine = new GameEngine();
