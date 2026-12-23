import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import type { Socket } from 'socket.io-client';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Diamond,
  Gamepad2,
  Loader2,
  Medal,
  Minus,
  Send,
  Square,
  Timer,
  TrendingUp,
  Triangle,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { Avatar, Button } from '../components/ui';
import { Logo } from '../components/Logo';
import { createSocket } from '../services/socket';
import type {
  AnswerResultPayload,
  CorrectInfo,
  GameFinishedPayload,
  GameStatus,
  LeaderboardEntry,
  PlayerSnapshot,
  PublicQuestion,
  QuestionEndedPayload,
} from '../types';
import { ANSWER_STYLES, avatarEmoji, questionTypeMeta } from '../utils/constants';
import { formatClock, formatNumber, shuffle } from '../utils/format';

interface Identity {
  sessionId: string;
  playerId: string;
  pin: string;
  nickname: string;
  avatar: string;
}

interface PlayState {
  loaded: boolean;
  status: GameStatus;
  quizTitle: string;
  index: number;
  total: number;
  question: PublicQuestion | null;
  endsAt: number | null;
  serverOffset: number;
  pausedRemainingMs: number | null;
  paused: boolean;
  questionEnded: boolean;
  endedPayload: QuestionEndedPayload | null;
  myResult: {
    answered: boolean;
    isCorrect: boolean | null;
    points: number;
    yourAnswer?: { selectedOptionIds?: string[]; text?: string; order?: string[] } | null;
    correctInfo?: CorrectInfo;
  } | null;
  answeredCurrent: boolean;
  leaderboard: LeaderboardEntry[];
  finished: GameFinishedPayload | null;
  player: { id: string; nickname: string; avatar: string; score: number; rank: number | null } | null;
  removed: boolean;
  fatalError: string | null;
}

const initialState: PlayState = {
  loaded: false,
  status: 'LOBBY',
  quizTitle: '',
  index: -1,
  total: 0,
  question: null,
  endsAt: null,
  serverOffset: 0,
  pausedRemainingMs: null,
  paused: false,
  questionEnded: false,
  endedPayload: null,
  myResult: null,
  answeredCurrent: false,
  leaderboard: [],
  finished: null,
  player: null,
  removed: false,
  fatalError: null,
};

const shapeIcons = [Triangle, Diamond, Circle, Square];

function fireConfetti() {
  const colors = ['#6C2BD9', '#8854E9', '#F5C542', '#26890C', '#E21B3C', '#1368CE', '#ffffff'];
  confetti({ particleCount: 90, spread: 75, origin: { y: 0.65 }, colors });
  setTimeout(() => confetti({ particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors }), 180);
  setTimeout(() => confetti({ particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors }), 320);
}

function correctInfoFrom(p: CorrectInfo): CorrectInfo {
  return {
    correctOptionIds: p.correctOptionIds || [],
    correctOrder: p.correctOrder || [],
    acceptedAnswers: p.acceptedAnswers || [],
    correctText: p.correctText || '',
    explanation: p.explanation || null,
  };
}

function mapSnapshot(snap: PlayerSnapshot): Partial<PlayState> {
  const finished: GameFinishedPayload | null =
    snap.status === 'FINISHED'
      ? {
          sessionId: snap.sessionId,
          leaderboard: snap.leaderboard || [],
          podium: (snap.leaderboard || []).slice(0, 3),
          reportId: null,
          summary: null,
        }
      : null;
  return {
    loaded: true,
    status: snap.status,
    quizTitle: snap.quizTitle,
    index: snap.currentIndex,
    total: snap.total,
    question: snap.question,
    endsAt: snap.questionEndsAt,
    serverOffset: snap.serverTime - Date.now(),
    pausedRemainingMs: snap.status === 'PAUSED' ? snap.remainingMs : null,
    paused: snap.status === 'PAUSED',
    questionEnded: snap.questionEnded,
    endedPayload: snap.endedPayload,
    myResult: snap.myResult
      ? { answered: snap.myResult.answered, isCorrect: snap.myResult.isCorrect, points: snap.myResult.points, correctInfo: snap.myResult.correctInfo }
      : snap.questionEnded && snap.endedPayload
        ? { answered: false, isCorrect: null, points: 0 }
        : null,
    answeredCurrent: snap.answeredCurrent,
    player: snap.player ? { id: snap.player.id, nickname: snap.player.nickname, avatar: snap.player.avatar, score: snap.player.score, rank: snap.player.rank } : null,
    leaderboard: snap.leaderboard || [],
    finished,
  };
}

export default function PlayerGame() {
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [identity] = useState<Identity | null>(() => {
    const fromState = (location.state as { identity?: Identity } | null)?.identity;
    if (fromState?.playerId) return fromState;
    try {
      const raw = sessionStorage.getItem(`quizora_player_${sessionId}`);
      if (raw) return JSON.parse(raw) as Identity;
    } catch {
      /* ignore */
    }
    return null;
  });

  const [state, setState] = useState<PlayState>(initialState);
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [submittedLabel, setSubmittedLabel] = useState<string | null>(null);
  const [pool, setPool] = useState<{ id: string; text: string }[]>([]);
  const socketRef = useRef<Socket | null>(null);

  // ---------------------------------------------------------------- socket wiring
  useEffect(() => {
    if (!identity) return;
    const socket = createSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('player:rejoin', { sessionId, playerId: identity.playerId });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('game:state', (snap: PlayerSnapshot) => {
      setState((s) => ({ ...s, ...mapSnapshot(snap), fatalError: null }));
    });

    socket.on('question:started', (p: { index: number; number: number; total: number; question: PublicQuestion; questionStartedAt: number; questionEndsAt: number; serverTime: number }) => {
      setNotice(null);
      setSubmitting(false);
      setSelectedIds([]);
      setOrderedIds([]);
      setTextAnswer('');
      setSubmittedLabel(null);
      setState((s) => ({
        ...s,
        loaded: true,
        status: 'IN_PROGRESS',
        paused: false,
        pausedRemainingMs: null,
        index: p.index,
        total: p.total,
        question: p.question,
        endsAt: p.questionEndsAt,
        serverOffset: p.serverTime - Date.now(),
        questionEnded: false,
        endedPayload: null,
        myResult: null,
        answeredCurrent: false,
        finished: null,
      }));
    });

    socket.on('question:timer', (p: { remainingMs: number; serverTime: number }) => {
      setState((s) => (s.status === 'IN_PROGRESS' ? { ...s, serverOffset: p.serverTime - Date.now() } : s));
    });

    socket.on('answer:received', (p: { received?: boolean; questionId?: string; reason?: string; receivedCount?: number }) => {
      if (typeof p.received !== 'boolean') return; // room-wide stats broadcast
      if (p.received) {
        setSubmitting(false);
        setState((s) => ({ ...s, answeredCurrent: true }));
        return;
      }
      setSubmitting(false);
      if (p.reason === 'duplicate') {
        setState((s) => ({ ...s, answeredCurrent: true }));
        setNotice('You already answered this question.');
      } else if (p.reason === 'late') {
        setNotice("Too late! Time ran out before your answer arrived.");
      } else if (p.reason === 'paused') {
        setNotice('The game is paused. Try again when the host resumes.');
      } else {
        setNotice('This question is closed. Wait for the next one.');
      }
    });

    socket.on('answer:result', (p: AnswerResultPayload) => {
      setState((s) => {
        const me = s.player;
        const lb = s.leaderboard.map((row) => (row.playerId === me?.id ? { ...row, score: p.totalScore, rank: p.rank ?? row.rank } : row)).sort((a, b) => a.rank - b.rank);
        return {
          ...s,
          myResult: { answered: p.answered, isCorrect: p.isCorrect, points: p.points, yourAnswer: p.yourAnswer, correctInfo: correctInfoFrom(p) },
          player: me ? { ...me, score: p.totalScore, rank: p.rank } : me,
          leaderboard: lb,
        };
      });
    });

    socket.on('question:ended', (p: QuestionEndedPayload) => {
      setState((s) => {
        const me = s.player;
        const mine = me ? p.leaderboard.find((r) => r.playerId === me.id) : undefined;
        let myResult = s.myResult;
        if (!myResult) myResult = { answered: false, isCorrect: null, points: 0 };
        if (myResult && !myResult.correctInfo) myResult = { ...myResult, correctInfo: correctInfoFrom(p) };
        return {
          ...s,
          status: 'IN_PROGRESS',
          questionEnded: true,
          endsAt: null,
          paused: false,
          pausedRemainingMs: null,
          endedPayload: p,
          myResult,
          leaderboard: p.leaderboard || [],
          player: me
            ? { ...me, score: mine?.score ?? me.score, rank: mine?.rank ?? me.rank }
            : me,
        };
      });
    });

    socket.on('leaderboard:updated', (p: { leaderboard: LeaderboardEntry[] }) => {
      setState((s) => ({ ...s, leaderboard: p.leaderboard || s.leaderboard }));
    });

    socket.on('game:paused', (p: { remainingMs: number }) => {
      setState((s) => ({ ...s, paused: true, pausedRemainingMs: p.remainingMs, status: 'PAUSED' }));
    });

    socket.on('game:resumed', (p: { questionEndsAt: number; serverTime: number }) => {
      setState((s) => ({ ...s, paused: false, pausedRemainingMs: null, endsAt: p.questionEndsAt, serverOffset: p.serverTime - Date.now(), status: 'IN_PROGRESS' }));
    });

    socket.on('game:finished', (p: GameFinishedPayload) => {
      setSubmitting(false);
      setState((s) => ({ ...s, status: 'FINISHED', finished: { ...p, leaderboard: p.leaderboard || [] }, question: null }));
    });

    socket.on('player:removed', (p: { message?: string }) => {
      setState((s) => ({ ...s, removed: true, fatalError: p?.message || 'The host removed you from the lobby.' }));
    });

    socket.on('game:error', (p: { message?: string; code?: string }) => {
      setSubmitting(false);
      if (p?.code === 'NOT_FOUND') {
        setState((s) => (s.loaded ? s : { ...s, fatalError: p?.message || 'Game session not found.' }));
        return;
      }
      if (p?.message) setNotice(p.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.playerId, sessionId]);

  // ---------------------------------------------------------------- clock (server-synced)
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (state.status !== 'IN_PROGRESS' || state.questionEnded || state.paused) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [state.status, state.questionEnded, state.paused]);

  const remainingMs = useMemo(() => {
    if (state.paused) return state.pausedRemainingMs ?? 0;
    if (!state.endsAt || state.questionEnded) return 0;
    return Math.max(0, state.endsAt - (now + state.serverOffset));
  }, [state.paused, state.pausedRemainingMs, state.endsAt, state.questionEnded, state.serverOffset, now]);

  const totalMs = (state.question?.timeLimit || 20) * 1000;
  const timeUp = state.status === 'IN_PROGRESS' && !state.questionEnded && !state.paused && !!state.endsAt && remainingMs <= 0;

  // Shuffle puzzle items when a new puzzle question starts. The order sent to the
  // player is the option order, so we shuffle on the client and never show the answer.
  useEffect(() => {
    if (state.question?.type === 'PUZZLE' && !state.questionEnded) {
      setPool(shuffle(state.question.options.map((o) => ({ id: o.id, text: o.text }))));
    }
  }, [state.question?.id, state.question?.type, state.questionEnded]);

  // Confetti on the podium.
  useEffect(() => {
    if (state.finished) fireConfetti();
  }, [state.finished]);

  // Autoscroll to top when a new question or result appears.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [state.index, state.questionEnded]);

  // ---------------------------------------------------------------- submit helpers
  const canAnswer = state.status === 'IN_PROGRESS' && !state.questionEnded && !state.paused && !state.answeredCurrent && !timeUp;

  const submitAnswer = useCallback(
    (answer: { selectedOptionIds?: string[]; text?: string; order?: string[] }, label: string) => {
      if (!state.question || !canAnswer || submitting) return;
      setSubmitting(true);
      setNotice(null);
      setSubmittedLabel(label);
      socketRef.current?.emit('player:submit-answer', { questionId: state.question.id, answer });
    },
    [state.question, canAnswer, submitting],
  );

  const toggleMulti = (id: string) => {
    if (!canAnswer) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // ================================================================ render states
  if (!identity) {
    return (
      <FullScreenMessage
        icon={<WifiOff className="h-8 w-8" />}
        title="You are not in this game"
        message="Join with the game PIN shown on the host screen to take part."
        action={
          <Link to="/join">
            <Button size="lg">Join a game</Button>
          </Link>
        }
      />
    );
  }

  if (state.removed) {
    return (
      <FullScreenMessage
        icon={<X className="h-8 w-8" />}
        title="You were removed from the lobby"
        message={state.fatalError || 'The host removed you from the lobby.'}
        action={
          <Link to="/join">
            <Button size="lg">Join another game</Button>
          </Link>
        }
      />
    );
  }

  if (state.fatalError) {
    return (
      <FullScreenMessage
        icon={<WifiOff className="h-8 w-8" />}
        title="Cannot reconnect to the game"
        message={state.fatalError}
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="lg" onClick={() => window.location.reload()}>
              Try again
            </Button>
            <Link to="/join">
              <Button size="lg" variant="outline" className="w-full">
                Join another game
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  if (!state.loaded) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-br from-primary-800 via-primary to-secondary px-5 text-white">
        <Logo light />
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm font-semibold">Connecting to the game...</p>
      </div>
    );
  }

  if (state.finished) {
    return <PodiumView finished={state.finished} player={state.player} quizTitle={state.quizTitle} onHome={() => navigate('/')} onJoin={() => navigate('/join')} />;
  }

  if (state.status === 'LOBBY') {
    return <LobbyView nickname={state.player?.nickname || identity.nickname} avatar={state.player?.avatar || identity.avatar} quizTitle={state.quizTitle} connected={connected} />;
  }

  const q = state.question;
  const meta = q ? questionTypeMeta(q.type) : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-800 via-primary to-secondary pb-10">
      <div className="bg-dots pointer-events-none fixed inset-0 opacity-20" />

      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-primary-800/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 px-2.5 text-sm font-extrabold text-white">
              {state.index + 1}/{state.total}
            </span>
            <span className="hidden text-sm font-bold text-white/90 sm:block">{state.quizTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-extrabold text-white">
              <Zap className="h-4 w-4 text-[#F5C542]" fill="currentColor" /> {formatNumber(state.player?.score ?? 0)}
            </span>
            {state.player?.rank && (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#F5C542] px-3 text-sm font-extrabold text-ink">
                <Trophy className="h-4 w-4" /> #{state.player.rank}
              </span>
            )}
          </div>
        </div>
        {/* Server-driven timer bar */}
        {state.status === 'IN_PROGRESS' && !state.questionEnded && (
          <div className="mx-auto max-w-3xl px-4 pb-3">
            <div className="flex items-center gap-3">
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full rounded-full transition-[width] duration-150 ease-linear ${remainingMs / totalMs > 0.5 ? 'bg-[#5CC23A]' : remainingMs / totalMs > 0.25 ? 'bg-[#F5C542]' : 'bg-[#FF5A6E]'}`}
                  style={{ width: `${Math.max(0, Math.min(100, (remainingMs / totalMs) * 100))}%` }}
                />
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-extrabold tabular-nums text-white">
                <Timer className="h-4 w-4" /> {Math.ceil(remainingMs / 1000)}s
              </span>
            </div>
          </div>
        )}
      </header>

      {!connected && (
        <div className="relative z-20 mx-auto mt-3 flex max-w-3xl items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2.5 text-sm font-semibold text-[#9a7200]">
          <Loader2 className="h-4 w-4 animate-spin" /> Connection lost. Reconnecting...
        </div>
      )}

      <main className="relative mx-auto max-w-3xl px-4 pt-5">
        {/* No exit-animation gate here: question and result views must switch instantly, even in a background tab. */}
        <div>
          {state.questionEnded ? (
            <motion.div key={`result-${state.index}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <ResultView
                state={state}
                onHome={() => navigate('/')}
              />
            </motion.div>
          ) : state.paused ? (
            <motion.div key="paused" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mt-10 rounded-4xl bg-white p-8 text-center shadow-pop">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-[#9a7200]">
                <Clock className="h-8 w-8" />
              </div>
              <h2 className="mt-5 text-2xl font-extrabold">Game paused</h2>
              <p className="mt-2 text-sm text-muted">The host paused the game. Your timer will continue when the game resumes.</p>
              <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-canvas px-4 py-2 text-sm font-bold text-ink">
                <Timer className="h-4 w-4 text-primary" /> {formatClock(remainingMs)} left
              </p>
            </motion.div>
          ) : q && meta ? (
            <motion.div key={`q-${q.id}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
              {/* Question card */}
              <div className="rounded-4xl bg-white p-5 shadow-pop sm:p-6">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary">{meta.label}</span>
                  {q.points > 0 ? (
                    <span className="rounded-full bg-[#FCF5E0] px-3 py-1 text-xs font-extrabold text-[#9a7200]">
                      {q.points === 2000 ? 'Double points · 2000' : `1000 pts`}
                    </span>
                  ) : (
                    <span className="rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-muted">Just for fun</span>
                  )}
                </div>
                <h1 className="text-balance mt-4 whitespace-pre-wrap text-center text-xl font-extrabold leading-snug sm:text-2xl">{q.text}</h1>
                {q.imageUrl && <img src={q.imageUrl} alt="" className="mx-auto mt-4 max-h-60 rounded-2xl object-contain" />}
                {q.type === 'QUIZ' && q.multi && !state.answeredCurrent && (
                  <p className="mt-3 text-center text-sm font-bold text-primary">Select all correct answers, then submit.</p>
                )}
                {q.type === 'SHORT_ANSWER' && !state.answeredCurrent && (
                  <p className="mt-3 text-center text-sm text-muted">Type your answer. Spelling is checked automatically.</p>
                )}
              </div>

              {/* Notice (late answer, paused, etc.) */}
              {notice && (
                <div role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-[#9a7200]">
                  {notice}
                </div>
              )}

              {/* Answer area */}
              {state.answeredCurrent ? (
                <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="rounded-4xl bg-white p-7 text-center shadow-pop">
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 16 }}
                    className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/10 text-success"
                  >
                    <Check className="h-8 w-8" strokeWidth={3} />
                  </motion.div>
                  <h2 className="mt-4 text-2xl font-extrabold">Answer locked in!</h2>
                  {submittedLabel && <p className="mt-2 text-sm font-semibold text-ink">Your answer: {submittedLabel}</p>}
                  <p className="mt-2 text-sm text-muted">Hang tight. The result shows when the question ends.</p>
                  <div className="mx-auto mt-5 flex w-fit items-center gap-2 rounded-full bg-canvas px-4 py-2 text-sm font-bold text-ink">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" /> Waiting for the question to end...
                  </div>
                </motion.div>
              ) : timeUp ? (
                <div className="rounded-4xl bg-white p-7 text-center shadow-pop">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-danger">
                    <Clock className="h-8 w-8" />
                  </div>
                  <h2 className="mt-4 text-2xl font-extrabold">Time's up!</h2>
                  <p className="mt-2 text-sm text-muted">Wait for the result and the next question.</p>
                </div>
              ) : q.type === 'SLIDE' ? (
                <div className="rounded-4xl bg-white/95 p-7 text-center shadow-pop">
                  <span className="text-4xl">📘</span>
                  <h2 className="mt-3 text-xl font-extrabold">Information slide</h2>
                  <p className="mt-2 text-sm text-muted">Read the slide on the screen. No answer is needed. The host will continue when ready.</p>
                </div>
              ) : (q.type === 'QUIZ' && q.multi) ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {q.options.map((opt, i) => {
                      const style = ANSWER_STYLES[i % 4]!;
                      const Icon = shapeIcons[i % 4]!;
                      const active = selectedIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleMulti(opt.id)}
                          className={`flex min-h-[76px] items-center gap-3 rounded-3xl ${style.bg} px-4 py-4 text-left text-white shadow-card transition active:scale-[0.98] ${active ? 'ring-4 ring-white ring-offset-2 ring-offset-primary-700' : 'hover:brightness-105'}`}
                        >
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-white/80 ${active ? 'bg-white text-ink' : ''}`}>
                            {active && <Check className="h-4 w-4" strokeWidth={3} />}
                          </span>
                          <Icon className="h-5 w-5 shrink-0 opacity-90" fill="currentColor" />
                          <span className="text-base font-bold leading-tight">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    size="lg"
                    className="h-14 w-full bg-white text-base text-primary hover:bg-primary-50"
                    disabled={selectedIds.length === 0 || submitting}
                    loading={submitting}
                    onClick={() => {
                      const labels = q.options.filter((o) => selectedIds.includes(o.id)).map((o) => o.text);
                      submitAnswer({ selectedOptionIds: selectedIds }, labels.join(', '));
                    }}
                  >
                    <Send className="h-5 w-5" /> Submit answer
                  </Button>
                </div>
              ) : q.type === 'QUIZ' || q.type === 'POLL' || q.type === 'TRUE_FALSE' ? (
                <div className={`grid gap-3 ${q.type === 'TRUE_FALSE' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  {q.options.map((opt, i) => {
                    const style = ANSWER_STYLES[i % 4]!;
                    const Icon = shapeIcons[i % 4]!;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => submitAnswer({ selectedOptionIds: [opt.id] }, opt.text)}
                        className={`flex min-h-[84px] items-center gap-3 rounded-3xl ${style.bg} px-4 py-5 text-left text-white shadow-card transition active:scale-[0.98] disabled:opacity-70 sm:min-h-[96px] ${q.type === 'TRUE_FALSE' ? 'flex-col justify-center gap-1 text-center' : ''}`}
                      >
                        <Icon className="h-6 w-6 shrink-0 opacity-90" fill="currentColor" />
                        <span className="text-lg font-extrabold leading-tight">{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : q.type === 'PUZZLE' ? (
                <PuzzleInput
                  pool={pool}
                  orderedIds={orderedIds}
                  optionText={(id) => q.options.find((o) => o.id === id)?.text || ''}
                  submitting={submitting}
                  onPickFromPool={(id) => {
                    setPool((p) => p.filter((x) => x.id !== id));
                    setOrderedIds((o) => [...o, id]);
                  }}
                  onPickFromSlots={(id) => {
                    setOrderedIds((o) => o.filter((x) => x !== id));
                    setPool((p) => [...p, { id, text: q.options.find((o) => o.id === id)?.text || '' }]);
                  }}
                  onSubmit={() => submitAnswer({ order: orderedIds }, orderedIds.map((id) => q.options.find((o) => o.id === id)?.text || '').join(' → '))}
                />
              ) : q.type === 'WORD_CLOUD' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = textAnswer.trim();
                    if (t) submitAnswer({ text: t }, t);
                  }}
                  className="rounded-4xl bg-white p-5 shadow-pop"
                >
                  <input
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value)}
                    maxLength={40}
                    placeholder="Type one word..."
                    autoFocus
                    className="h-14 w-full rounded-2xl border-2 border-primary-100 bg-canvas px-4 text-center text-lg font-bold focus:border-primary focus:bg-white focus:outline-none"
                  />
                  <Button type="submit" size="lg" className="mt-3 h-14 w-full text-base" loading={submitting} disabled={!textAnswer.trim()}>
                    <Send className="h-5 w-5" /> Send word
                  </Button>
                </form>
              ) : q.type === 'SHORT_ANSWER' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = textAnswer.trim();
                    if (t) submitAnswer({ text: t }, t);
                  }}
                  className="rounded-4xl bg-white p-5 shadow-pop"
                >
                  <input
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value)}
                    maxLength={120}
                    placeholder="Type your answer..."
                    autoFocus
                    className="h-14 w-full rounded-2xl border-2 border-primary-100 bg-canvas px-4 text-center text-lg font-bold focus:border-primary focus:bg-white focus:outline-none"
                  />
                  <Button type="submit" size="lg" className="mt-3 h-14 w-full text-base" loading={submitting} disabled={!textAnswer.trim()}>
                    <Send className="h-5 w-5" /> Submit answer
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = textAnswer.trim();
                    if (t) submitAnswer({ text: t }, t);
                  }}
                  className="rounded-4xl bg-white p-5 shadow-pop"
                >
                  <textarea
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="Share your thoughts..."
                    autoFocus
                    className="w-full resize-none rounded-2xl border-2 border-primary-100 bg-canvas px-4 py-3 text-base font-medium focus:border-primary focus:bg-white focus:outline-none"
                  />
                  <Button type="submit" size="lg" className="mt-3 h-14 w-full text-base" loading={submitting} disabled={!textAnswer.trim()}>
                    <Send className="h-5 w-5" /> Send response
                  </Button>
                </form>
              )}
            </motion.div>
          ) : (
            <div key="waiting" className="mt-10 rounded-4xl bg-white p-8 text-center shadow-pop">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
              <p className="mt-3 text-sm font-semibold text-muted">Get ready for the next question...</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

// ================================================================ sub views
function FullScreenMessage({ icon, title, message, action }: { icon: React.ReactNode; title: string; message: string; action?: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary px-5 text-white">
      <div className="bg-dots absolute inset-0 opacity-25" />
      <div className="relative w-full max-w-md rounded-4xl bg-white p-8 text-center text-ink shadow-pop">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-primary-50 text-primary">{icon}</div>
        <h1 className="mt-5 text-2xl font-extrabold">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{message}</p>
        {action && <div className="mt-6 flex justify-center">{action}</div>}
        <Link to="/" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Quizora
        </Link>
      </div>
    </div>
  );
}

function LobbyView({ nickname, avatar, quizTitle, connected }: { nickname: string; avatar: string; quizTitle: string; connected: boolean }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary text-white">
      <div className="bg-dots absolute inset-0 opacity-25" />
      <div className="pointer-events-none absolute -left-24 top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-96 w-96 rounded-full bg-[#D89E00]/25 blur-3xl" />

      <header className="relative flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo light to="/" />
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${connected ? 'bg-white/15 text-white' : 'bg-amber-400/20 text-amber-100'}`}>
          <span className={`h-2 w-2 rounded-full ${connected ? 'bg-[#7BE05A]' : 'bg-amber-300'}`} /> {connected ? 'Connected' : 'Reconnecting'}
        </span>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-5 py-8">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md text-center">
          <motion.div
            initial={{ scale: 0.5, rotate: -12 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-white text-7xl shadow-pop ring-8 ring-white/20"
          >
            <span aria-hidden>{avatarEmoji(avatar)}</span>
          </motion.div>
          <h1 className="mt-6 text-3xl font-extrabold sm:text-4xl">You're in!</h1>
          <p className="mt-2 text-base text-white/85">You're in! Waiting for the host to start the game.</p>

          <div className="mt-6 rounded-3xl bg-white/12 p-5 backdrop-blur-sm ring-1 ring-white/15">
            <p className="text-xs font-bold uppercase tracking-widest text-white/60">Playing as</p>
            <p className="mt-1 text-xl font-extrabold">{nickname}</p>
            {quizTitle && (
              <>
                <div className="mx-auto my-4 h-px w-16 bg-white/20" />
                <p className="text-xs font-bold uppercase tracking-widest text-white/60">Quiz</p>
                <p className="mt-1 text-base font-bold text-white/95">{quizTitle}</p>
              </>
            )}
          </div>

          <div className="mt-6 flex items-center justify-center gap-2 text-sm text-white/75">
            <motion.span animate={{ rotate: 360 }} transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}>
              <Loader2 className="h-4 w-4" />
            </motion.span>
            The host will start the game soon. Keep this page open.
          </div>
        </motion.div>
      </main>
    </div>
  );
}

function PuzzleInput({
  pool,
  orderedIds,
  optionText,
  submitting,
  onPickFromPool,
  onPickFromSlots,
  onSubmit,
}: {
  pool: { id: string; text: string }[];
  orderedIds: string[];
  optionText: (id: string) => string;
  submitting: boolean;
  onPickFromPool: (id: string) => void;
  onPickFromSlots: (id: string) => void;
  onSubmit: () => void;
}) {
  const total = pool.length + orderedIds.length;
  return (
    <div className="rounded-4xl bg-white p-5 shadow-pop">
      <p className="text-center text-sm font-bold text-ink">Put these items in the correct order. Tap them from the list below, in order.</p>

      <div className="mt-4 space-y-2">
        {orderedIds.length === 0 && (
          <div className="rounded-2xl border-2 border-dashed border-primary-200 px-4 py-5 text-center text-sm text-muted">Your order will appear here.</div>
        )}
        {orderedIds.map((id, i) => (
          <motion.button
            key={id}
            layout
            type="button"
            onClick={() => onPickFromSlots(id)}
            className="flex w-full items-center gap-3 rounded-2xl bg-primary-50 px-4 py-3 text-left transition hover:bg-primary-100"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-extrabold text-white">{i + 1}</span>
            <span className="flex-1 text-sm font-bold text-ink">{optionText(id)}</span>
            <X className="h-4 w-4 text-muted" />
          </motion.button>
        ))}
      </div>

      {pool.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wider text-muted">Available items</p>
          <div className="space-y-2">
            {pool.map((item) => (
              <motion.button
                key={item.id}
                layout
                type="button"
                onClick={() => onPickFromPool(item.id)}
                className="flex w-full items-center gap-3 rounded-2xl border-2 border-primary-100 bg-white px-4 py-3 text-left text-sm font-bold text-ink transition hover:border-primary hover:bg-primary-50"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-canvas text-primary">
                  <ArrowRight className="h-4 w-4" />
                </span>
                {item.text}
              </motion.button>
            ))}
          </div>
        </>
      )}

      <Button size="lg" className="mt-4 h-14 w-full text-base" disabled={orderedIds.length !== total || total === 0 || submitting} loading={submitting} onClick={onSubmit}>
        <Send className="h-5 w-5" /> Submit order
      </Button>
    </div>
  );
}

function ResultView({ state, onHome }: { state: PlayState; onHome: () => void }) {
  const p = state.endedPayload;
  const my = state.myResult;
  const q = state.question;
  if (!p) return null;
  const info: CorrectInfo = correctInfoFrom(p);
  const answered = my?.answered ?? false;
  const isCorrect = my?.isCorrect ?? null;
  const points = my?.points ?? 0;
  const ungraded = isCorrect === null;
  const isSlide = p.type === 'SLIDE';
  const meta = questionTypeMeta(p.type);
  const me = state.player;
  const rankChange = me?.rank ? (p.leaderboard.find((r) => r.playerId === me.id)?.rankChange ?? 0) : 0;

  let bannerBg = 'bg-white';
  let icon = <Minus className="h-8 w-8" strokeWidth={3} />;
  let iconBg = 'bg-gray-100 text-muted';
  let title = 'No answer';
  let subtitle = 'Time ran out before your answer arrived.';

  if (isSlide) {
    icon = <CheckCircle2 className="h-8 w-8" strokeWidth={2.5} />;
    iconBg = 'bg-primary-50 text-primary';
    title = 'On to the next one!';
    subtitle = 'This was an information slide.';
  } else if (answered && isCorrect === true) {
    bannerBg = 'bg-gradient-to-br from-[#26890C] to-[#3FAF1F] text-white';
    icon = <Check className="h-8 w-8" strokeWidth={3} />;
    iconBg = 'bg-white/20 text-white';
    title = 'Correct!';
    subtitle = `+${formatNumber(points)} points`;
  } else if (answered && isCorrect === false) {
    bannerBg = 'bg-gradient-to-br from-[#E21B3C] to-[#F0465F] text-white';
    icon = <X className="h-8 w-8" strokeWidth={3} />;
    iconBg = 'bg-white/20 text-white';
    title = 'Not quite';
    subtitle = 'The correct answer is shown below.';
  } else if (answered && ungraded) {
    icon = <CheckCircle2 className="h-8 w-8" strokeWidth={2.5} />;
    iconBg = 'bg-primary-50 text-primary';
    title = 'Answer received!';
    subtitle = p.type === 'POLL' ? 'See how everyone voted below.' : p.type === 'WORD_CLOUD' ? 'See the word cloud below.' : 'Thanks for sharing your response.';
  }

  const distTotal = p.distribution.reduce((s, d) => s + d.count, 0);
  const maxCount = Math.max(1, ...p.distribution.map((d) => d.count));
  const selfEntry = me ? state.leaderboard.find((r) => r.playerId === me.id) : undefined;

  return (
    <div className="space-y-4 pb-4">
      {/* Result banner */}
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className={`rounded-4xl p-6 text-center shadow-pop ${bannerBg}`}>
        <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${iconBg}`}>{icon}</div>
        <h1 className="mt-3 text-3xl font-extrabold">{title}</h1>
        <p className={`mt-1 text-base font-bold ${answered && (isCorrect === true || isCorrect === false) ? 'text-white/90' : 'text-muted'}`}>{subtitle}</p>
        {points > 0 && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-1.5 text-sm font-extrabold">
            <Zap className="h-4 w-4" fill="currentColor" /> +{formatNumber(points)} pts
          </div>
        )}
        {me && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-extrabold ${answered && (isCorrect === true || isCorrect === false) ? 'bg-black/15 text-white' : 'bg-canvas text-ink'}`}>
              <Zap className="h-4 w-4" /> {formatNumber(me.score)} pts total
            </span>
            {me.rank && (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-extrabold ${answered && (isCorrect === true || isCorrect === false) ? 'bg-black/15 text-white' : 'bg-canvas text-ink'}`}>
                <Trophy className="h-4 w-4" /> #{me.rank} place
                {rankChange > 0 && <span className="inline-flex items-center text-[#9BE37F]"><ArrowUp className="h-3.5 w-3.5" strokeWidth={3} />{rankChange}</span>}
                {rankChange < 0 && <span className="inline-flex items-center text-[#FF9AA8]"><ArrowDown className="h-3.5 w-3.5" strokeWidth={3} />{Math.abs(rankChange)}</span>}
              </span>
            )}
          </div>
        )}
      </motion.div>

      {/* Correct answer + explanation */}
      {!isSlide && (
        <CardBlock>
          <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Question</p>
          <p className="mt-1 text-base font-extrabold leading-snug">{p.questionText}</p>
          <div className="mt-4 rounded-2xl bg-success/10 px-4 py-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-success">Correct answer</p>
            <p className="mt-1 text-base font-extrabold text-ink">
              {p.type === 'QUIZ' || p.type === 'TRUE_FALSE'
                ? info.correctText || '-'
                : p.type === 'PUZZLE'
                  ? p.distribution.length && q
                    ? info.correctOrder.map((id) => q.options.find((o) => o.id === id)?.text || '').filter(Boolean).join(' → ')
                    : '-'
                  : p.type === 'SHORT_ANSWER'
                    ? info.acceptedAnswers.join(' / ') || '-'
                    : p.type === 'POLL'
                      ? "It's an opinion poll - no right answer!"
                      : p.type === 'WORD_CLOUD'
                        ? 'Every word counts!'
                        : 'Open responses are not graded automatically.'}
            </p>
          </div>
          {info.explanation && (
            <div className="mt-3 rounded-2xl bg-primary-50 px-4 py-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Why?</p>
              <p className="mt-1 text-sm leading-relaxed text-ink/85">{info.explanation}</p>
            </div>
          )}
        </CardBlock>
      )}

      {/* Distribution */}
      {p.distribution.length > 0 && p.type !== 'SLIDE' && (
        <CardBlock>
          <p className="text-xs font-extrabold uppercase tracking-widest text-muted">
            {p.type === 'WORD_CLOUD' ? 'Word cloud' : p.type === 'OPEN_ENDED' ? 'Responses' : p.type === 'POLL' ? 'Live poll results' : 'How everyone answered'}
          </p>
          {p.type === 'WORD_CLOUD' ? (
            <WordCloud items={p.distribution} />
          ) : p.type === 'OPEN_ENDED' ? (
            <div className="mt-3 space-y-2">
              {p.distribution.map((d, i) => (
                <div key={i} className="rounded-2xl bg-canvas px-4 py-2.5 text-sm leading-relaxed text-ink/85">
                  {d.label}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {p.distribution.map((d, i) => (
                <div key={d.optionId || i}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      {d.isCorrect && <Check className="h-4 w-4 text-success" strokeWidth={3} />}
                      {d.label || '(empty)'}
                    </span>
                    <span className="shrink-0 text-xs font-bold text-muted">
                      {d.count} {d.count === 1 ? 'answer' : 'answers'}
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-canvas">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${(d.count / Math.max(1, distTotal)) * 100}%` }}
                      transition={{ duration: 0.5, delay: i * 0.05 }}
                      className={`h-full rounded-full ${d.isCorrect ? 'bg-success' : 'bg-primary-300'}`}
                      style={{ minWidth: d.count > 0 ? 8 : 0 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBlock>
      )}

      {/* Leaderboard */}
      {p.leaderboard.length > 0 && (
        <CardBlock>
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Leaderboard</p>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-muted">
              <TrendingUp className="h-3.5 w-3.5" /> Top {p.leaderboard.length}
            </span>
          </div>
          <LeaderboardList entries={p.leaderboard} myId={me?.id} />
        </CardBlock>
      )}

      {/* Next step */}
      <div className="rounded-3xl bg-white/15 px-5 py-4 text-center text-white backdrop-blur-sm">
        {p.isLast ? (
          <p className="inline-flex items-center gap-2 text-sm font-bold">
            <Loader2 className="h-4 w-4 animate-spin" /> Final results are coming up...
          </p>
        ) : (
          <p className="text-sm font-bold">Waiting for the host to continue...</p>
        )}
        {!p.isLast && <p className="mt-1 text-xs text-white/70">Question {p.number} of {p.total} · {meta.label}</p>}
        {p.isLast && (
          <button type="button" onClick={onHome} className="mt-2 text-xs font-semibold text-white/75 underline underline-offset-2 hover:text-white">
            Back to home
          </button>
        )}
      </div>
      {selfEntry && <span className="sr-only">Your rank: {selfEntry.rank}</span>}
    </div>
  );
}

function CardBlock({ children }: { children: React.ReactNode }) {
  return <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-4xl bg-white p-5 shadow-card sm:p-6">{children}</motion.div>;
}

function WordCloud({ items }: { items: { label: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const palette = ['text-primary', 'text-[#1368CE]', 'text-[#E21B3C]', 'text-[#26890C]', 'text-[#9a7200]', 'text-secondary', 'text-ink'];
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
      {items.map((item, i) => (
        <span
          key={item.label + i}
          className={`font-extrabold leading-none ${palette[i % palette.length]}`}
          style={{ fontSize: `${Math.round(14 + (item.count / max) * 24)}px` }}
          title={`${item.count} ${item.count === 1 ? 'time' : 'times'}`}
        >
          {item.label}
        </span>
      ))}
    </div>
  );
}

function LeaderboardList({ entries, myId }: { entries: LeaderboardEntry[]; myId?: string }) {
  return (
    <div className="mt-3 space-y-2">
      {entries.map((entry) => {
        const isMe = entry.playerId === myId;
        return (
          <motion.div
            key={entry.playerId}
            layout
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${isMe ? 'bg-primary-50 ring-2 ring-primary/30' : 'bg-canvas'}`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${entry.rank === 1 ? 'bg-[#F5C542] text-ink' : entry.rank === 2 ? 'bg-[#D9DCE5] text-ink' : entry.rank === 3 ? 'bg-[#E8B48A] text-ink' : 'bg-white text-muted'}`}>
              {entry.rank}
            </span>
            <Avatar avatar={entry.avatar} name={entry.nickname} size="sm" />
            <span className="flex-1 truncate text-sm font-bold">
              {entry.nickname} {isMe && <span className="ml-1 text-xs font-extrabold text-primary">(you)</span>}
            </span>
            {entry.rankChange > 0 && (
              <span className="inline-flex items-center text-xs font-extrabold text-success">
                <ArrowUp className="h-3.5 w-3.5" strokeWidth={3} />{entry.rankChange}
              </span>
            )}
            {entry.rankChange < 0 && (
              <span className="inline-flex items-center text-xs font-extrabold text-danger">
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={3} />{Math.abs(entry.rankChange)}
              </span>
            )}
            <span className="w-16 text-right text-sm font-extrabold text-primary">{formatNumber(entry.score)}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

function PodiumView({
  finished,
  player,
  quizTitle,
  onHome,
  onJoin,
}: {
  finished: GameFinishedPayload;
  player: PlayState['player'];
  quizTitle: string;
  onHome: () => void;
  onJoin: () => void;
}) {
  const podium = (finished.podium && finished.podium.length ? finished.podium : finished.leaderboard.slice(0, 3)).slice(0, 3);
  const first = podium[0];
  const second = podium[1];
  const third = podium[2];
  const myEntry = player ? finished.leaderboard.find((r) => r.playerId === player.id) : undefined;
  const myRank = myEntry?.rank ?? player?.rank ?? null;
  const myScore = myEntry?.score ?? player?.score ?? 0;

  const place = (entry: LeaderboardEntry | undefined, height: string, medal: string, delay: number, big = false) => {
    if (!entry) return <div className="flex-1" />;
    const isMe = entry.playerId === player?.id;
    return (
      <motion.div initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, type: 'spring', stiffness: 160, damping: 18 }} className="flex flex-1 flex-col items-center justify-end">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: delay + 0.15, type: 'spring', stiffness: 260, damping: 14 }} className="relative">
          {big && <span className="absolute -top-9 left-1/2 -translate-x-1/2 text-4xl" aria-hidden>👑</span>}
          <Avatar avatar={entry.avatar} name={entry.nickname} size={big ? 'xl' : 'lg'} ring className={isMe ? 'ring-[#F5C542]' : ''} />
        </motion.div>
        <p className={`mt-2 max-w-[110px] truncate text-center font-extrabold text-white ${big ? 'text-lg' : 'text-sm'}`}>{entry.nickname}</p>
        <p className="text-xs font-bold text-white/70">{formatNumber(entry.score)} pts</p>
        <div className={`mt-2 flex w-full flex-col items-center justify-center rounded-t-3xl ${medal} ${height} shadow-pop`}>
          <span className={`font-extrabold ${big ? 'text-5xl text-ink' : 'text-3xl text-ink/80'}`}>{entry.rank}</span>
          {isMe && <span className="mt-1 rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-ink">You</span>}
        </div>
      </motion.div>
    );
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-primary-800 via-[#2a0d5c] to-[#160633] text-white">
      <div className="bg-dots absolute inset-0 opacity-20" />
      <div className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-primary/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 top-32 h-96 w-96 rounded-full bg-[#D89E00]/20 blur-3xl" />

      <div className="relative mx-auto max-w-3xl px-4 pb-12 pt-8 sm:px-6">
        <div className="text-center">
          <Logo light className="justify-center" />
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 text-xs font-extrabold uppercase tracking-[0.25em] text-[#F5C542]">
            Final results
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-2 text-3xl font-extrabold sm:text-5xl">
            Game over!
          </motion.h1>
          {quizTitle && <p className="mt-2 text-sm font-semibold text-white/70">{quizTitle}</p>}
        </div>

        {/* Podium */}
        <div className="mt-10 flex items-end justify-center gap-2 sm:gap-4">
          {place(second, 'h-24 sm:h-28', 'bg-gradient-to-b from-[#E3E6EE] to-[#B9BECC]', 0.35)}
          {place(first, 'h-36 sm:h-44', 'bg-gradient-to-b from-[#FFE066] to-[#F5C542]', 0.15, true)}
          {place(third, 'h-16 sm:h-20', 'bg-gradient-to-b from-[#F0C29E] to-[#D99562]', 0.5)}
        </div>

        {/* My result */}
        {player && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }} className="mx-auto mt-8 flex max-w-md flex-col items-center gap-2 rounded-3xl bg-white/10 px-5 py-4 text-center ring-1 ring-white/15 backdrop-blur-sm sm:flex-row sm:text-left">
            <Avatar avatar={player.avatar} name={player.nickname} size="md" />
            <div className="flex-1">
              <p className="text-sm font-extrabold">{player.nickname}</p>
              <p className="text-xs text-white/70">
                {myRank ? `You finished #${myRank}` : 'Thanks for playing'} · {formatNumber(myScore)} points
              </p>
            </div>
            {myRank && myRank <= 3 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5C542] px-3 py-1.5 text-xs font-extrabold text-ink">
                <Medal className="h-4 w-4" /> Top {myRank}
              </span>
            )}
          </motion.div>
        )}

        {/* Full leaderboard */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }} className="mt-6 rounded-4xl bg-white p-5 text-ink shadow-pop sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold">Final leaderboard</h2>
            {finished.summary && (
              <span className="text-xs font-semibold text-muted">
                {finished.summary.totalPlayers} {finished.summary.totalPlayers === 1 ? 'player' : 'players'} · avg {formatNumber(finished.summary.averageScore)} pts
              </span>
            )}
          </div>
          <div className="mt-4 space-y-2">
            {finished.leaderboard.map((entry, i) => {
              const isMe = entry.playerId === player?.id;
              return (
                <motion.div
                  key={entry.playerId}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.85 + i * 0.04 }}
                  className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${isMe ? 'bg-primary-50 ring-2 ring-primary/30' : 'bg-canvas'}`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${entry.rank === 1 ? 'bg-[#F5C542] text-ink' : entry.rank === 2 ? 'bg-[#D9DCE5] text-ink' : entry.rank === 3 ? 'bg-[#E8B48A] text-ink' : 'bg-white text-muted'}`}>
                    {entry.rank}
                  </span>
                  <Avatar avatar={entry.avatar} name={entry.nickname} size="sm" />
                  <span className="flex-1 truncate text-sm font-bold">
                    {entry.nickname} {isMe && <span className="ml-1 text-xs font-extrabold text-primary">(you)</span>}
                  </span>
                  <span className="text-sm font-extrabold text-primary">{formatNumber(entry.score)}</span>
                </motion.div>
              );
            })}
          </div>
          {!finished.leaderboard.some((e) => e.playerId === player?.id) && myRank && (
            <p className="mt-3 rounded-2xl bg-canvas px-3 py-2.5 text-center text-xs font-semibold text-muted">Your final rank: #{myRank} with {formatNumber(myScore)} points.</p>
          )}
        </motion.div>

        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button size="lg" className="bg-white text-primary hover:bg-primary-50" onClick={onJoin}>
            <Gamepad2 className="h-5 w-5" /> Join another game
          </Button>
          <Button size="lg" variant="outline" className="border-2 border-white/35 bg-transparent text-white hover:border-white hover:bg-white/10" onClick={onHome}>
            Back to home
          </Button>
        </div>
      </div>
    </div>
  );
}
