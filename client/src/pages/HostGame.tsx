import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import QRCode from 'qrcode';
import type { Socket } from 'socket.io-client';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Crown,
  Diamond,
  ExternalLink,
  Eye,
  Gamepad2,
  Loader2,
  LogOut,
  Medal,
  Pause,
  Play,
  PlayCircle,
  QrCode,
  RefreshCw,
  Square,
  Timer,
  Trash2,
  Triangle,
  Trophy,
  UserX,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { Avatar, Button, ConfirmDialog, CoverImage, Modal } from '../components/ui';
import { Logo } from '../components/Logo';
import { useAuth } from '../contexts/AuthContext';
import { createSocket } from '../services/socket';
import { quizApi } from '../services/api';
import { toast } from 'sonner';
import type {
  DistributionItem,
  GameCreatedPayload,
  GameFinishedPayload,
  GameStatus,
  HostSnapshot,
  LeaderboardEntry,
  LobbyPlayer,
  PublicQuestion,
  Quiz,
  QuestionEndedPayload,
} from '../types';
import { ANSWER_STYLES, questionTypeMeta } from '../utils/constants';
import { formatClock, formatNumber } from '../utils/format';

type Phase = 'creating' | 'lobby' | 'question' | 'ended' | 'finished' | 'error';

interface ActiveQuestion {
  index: number;
  number: number;
  total: number;
  question: PublicQuestion;
  endsAt: number;
  offset: number;
}

const shapeIcons = [Triangle, Diamond, Circle, Square];

function fireConfetti() {
  const colors = ['#6C2BD9', '#8854E9', '#F5C542', '#26890C', '#E21B3C', '#1368CE', '#ffffff'];
  confetti({ particleCount: 140, spread: 90, origin: { y: 0.6 }, colors });
  setTimeout(() => confetti({ particleCount: 80, angle: 60, spread: 65, origin: { x: 0, y: 0.7 }, colors }), 200);
  setTimeout(() => confetti({ particleCount: 80, angle: 120, spread: 65, origin: { x: 1, y: 0.7 }, colors }), 380);
}

function formatPin(pin: string) {
  return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

export default function HostGame() {
  const { quizId = '' } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();

  const [phase, setPhase] = useState<Phase>('creating');
  const [error, setError] = useState<string | null>(null);
  const [game, setGame] = useState<GameCreatedPayload | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [players, setPlayers] = useState<LobbyPlayer[]>([]);
  const [question, setQuestion] = useState<ActiveQuestion | null>(null);
  const [ended, setEnded] = useState<QuestionEndedPayload | null>(null);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [distribution, setDistribution] = useState<DistributionItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [finished, setFinished] = useState<GameFinishedPayload | null>(null);
  const [paused, setPaused] = useState(false);
  const [pausedRemainingMs, setPausedRemainingMs] = useState(0);
  const [connected, setConnected] = useState(true);
  const [qr, setQr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'end-game' | 'leave'>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>('creating');
  const pendingAdvance = useRef(false);
  phaseRef.current = phase;

  const joinUrl = useMemo(() => (game ? `${window.location.origin}/join?pin=${game.pin}` : ''), [game]);

  // Load quiz details (for the preview modal and a friendly title while connecting).
  useEffect(() => {
    if (!quizId) return;
    quizApi
      .get(quizId)
      .then((res) => setQuiz(res.quiz))
      .catch(() => undefined);
  }, [quizId]);

  // QR code for the join link.
  useEffect(() => {
    if (!joinUrl) return;
    let cancelled = false;
    QRCode.toDataURL(joinUrl, { width: 480, margin: 1, color: { dark: '#32106B', light: '#FFFFFF' }, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [joinUrl]);

  // ---------------------------------------------------------------- socket wiring
  useEffect(() => {
    if (!token || !quizId) return;
    const socket = createSocket(token);
    socketRef.current = socket;

    const connect = () => {
      setConnected(true);
      if (sessionIdRef.current) socket.emit('host:rejoin', { sessionId: sessionIdRef.current, token });
      else socket.emit('host:create', { quizId, token });
    };
    socket.on('connect', connect);
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('game:created', (p: GameCreatedPayload) => {
      sessionIdRef.current = p.sessionId;
      setGame((old) => ({ ...p, players: p.players?.length ? p.players : old?.sessionId === p.sessionId ? old.players : p.players || [] }));
      setPlayers((old) => (p.players?.length ? p.players : old));
      setPhase('lobby');
      setError(null);
    });

    socket.on('lobby:updated', (p: { players: LobbyPlayer[]; status?: GameStatus }) => {
      setPlayers(p.players || []);
    });

    socket.on('game:resumed-state', (snap: HostSnapshot) => {
      setPlayers(snap.players || []);
      setPaused(snap.status === 'PAUSED');
      setPausedRemainingMs(snap.remainingMs || 0);
      if (snap.status === 'FINISHED') return;
      if (snap.questionEnded && snap.endedPayload) {
        setEnded(snap.endedPayload);
        setLeaderboard(snap.endedPayload.leaderboard || []);
        setQuestion(snap.question ? { index: snap.currentIndex, number: snap.currentIndex + 1, total: snap.total, question: snap.question, endsAt: snap.questionEndsAt || 0, offset: snap.serverTime - Date.now() } : null);
        // The ended payload carries the question text; keep a light question object for rendering.
        setPhase('ended');
        return;
      }
      if (snap.question && snap.currentIndex >= 0) {
        setQuestion({
          index: snap.currentIndex,
          number: snap.currentIndex + 1,
          total: snap.total,
          question: snap.question,
          endsAt: snap.questionEndsAt || Date.now(),
          offset: snap.serverTime - Date.now(),
        });
        setEnded(null);
        setAnsweredCount(snap.answeredCount || 0);
        setDistribution([]);
        setPhase('question');
      } else if (snap.status === 'IN_PROGRESS') {
        setPhase('question');
      }
    });

    socket.on('game:started', () => {
      setEnded(null);
      setFinished(null);
      setPhase('question');
    });

    socket.on('question:started', (p: { index: number; number: number; total: number; question: PublicQuestion; questionStartedAt: number; questionEndsAt: number; serverTime: number }) => {
      pendingAdvance.current = false;
      setQuestion({ index: p.index, number: p.number, total: p.total, question: p.question, endsAt: p.questionEndsAt, offset: p.serverTime - Date.now() });
      setEnded(null);
      setAnsweredCount(0);
      setDistribution([]);
      setPaused(false);
      setPhase('question');
    });

    socket.on('question:timer', (p: { remainingMs: number; serverTime: number }) => {
      setQuestion((q) => (q ? { ...q, offset: p.serverTime - Date.now() } : q));
    });

    socket.on('answer:received', (p: { questionId?: string; answeredCount?: number; totalPlayers?: number; distribution?: DistributionItem[] }) => {
      if (typeof p.answeredCount !== 'number') return; // our own ack
      setAnsweredCount(p.answeredCount);
      setDistribution(p.distribution || []);
    });

    socket.on('question:ended', (p: QuestionEndedPayload) => {
      setEnded(p);
      setLeaderboard(p.leaderboard || []);
      setPaused(false);
      setQuestion((q) => (q ? { ...q, endsAt: 0 } : q));
      if (pendingAdvance.current && p.type === 'SLIDE') {
        pendingAdvance.current = false;
        socket.emit('host:next-question');
        return;
      }
      setPhase('ended');
    });

    socket.on('leaderboard:updated', (p: { leaderboard: LeaderboardEntry[] }) => {
      setLeaderboard(p.leaderboard || []);
    });

    socket.on('game:paused', (p: { remainingMs: number }) => {
      setPaused(true);
      setPausedRemainingMs(p.remainingMs);
    });

    socket.on('game:resumed', (p: { questionEndsAt: number; serverTime: number }) => {
      setPaused(false);
      setQuestion((q) => (q ? { ...q, endsAt: p.questionEndsAt, offset: p.serverTime - Date.now() } : q));
    });

    socket.on('game:finished', (p: GameFinishedPayload) => {
      setFinished(p);
      setPhase('finished');
      setQuestion(null);
      setEnded(null);
      // Refresh the player list so the podium has avatars even after a reconnect.
      if (p.leaderboard?.length) setPlayers((old) => old.map((pl) => ({ ...pl, score: p.leaderboard.find((e) => e.playerId === pl.id)?.score ?? pl.score })));
    });

    socket.on('game:error', (p: { message?: string; code?: string }) => {
      if (phaseRef.current === 'creating') {
        setError(p?.message || 'Could not start the game.');
        setPhase('error');
      } else if (p?.message) {
        toast.error(p.message);
      }
    });

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [quizId, token]);

  // Confetti on the podium.
  useEffect(() => {
    if (phase === 'finished') fireConfetti();
  }, [phase]);

  // Host timer clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== 'question' || paused) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [phase, paused]);

  const remainingMs = paused ? pausedRemainingMs : question && question.endsAt ? Math.max(0, question.endsAt - (now + question.offset)) : 0;
  const totalMs = (question?.question.timeLimit || 20) * 1000;
  const liveCounts = useMemo(() => {
    const map: Record<string, number> = {};
    distribution.forEach((d) => {
      if (d.optionId) map[d.optionId] = d.count;
    });
    return map;
  }, [distribution]);

  const emit = useCallback((event: string, payload?: unknown) => {
    socketRef.current?.emit(event, payload);
  }, []);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      toast.success('Join link copied!');
    } catch {
      toast.error('Could not copy the link. Select and copy it manually.');
    }
  };

  // ---------------------------------------------------------------- render helpers
  if (phase === 'creating') {
    return (
      <FullScreen>
        <div className="flex flex-col items-center text-center text-white">
          <Logo light className="mb-10" />
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}>
            <Loader2 className="h-10 w-10" />
          </motion.div>
          <h1 className="mt-5 text-2xl font-extrabold">{quiz?.title || 'Your quiz'}</h1>
          <p className="mt-2 text-sm text-white/75">Creating your game room and PIN...</p>
        </div>
      </FullScreen>
    );
  }

  if (phase === 'error' || !game) {
    return (
      <FullScreen>
        <div className="w-full max-w-md rounded-4xl bg-white p-8 text-center text-ink shadow-pop">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-danger">
            <WifiOff className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold">Could not start the game</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{error || 'Something went wrong while creating the game room.'}</p>
          <div className="mt-6 flex flex-col gap-2">
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
            <Button variant="outline" onClick={() => navigate('/library')}>
              Back to my library
            </Button>
          </div>
        </div>
      </FullScreen>
    );
  }

  // ---------------------------------------------------------------- FINISHED (podium)
  if (phase === 'finished' && finished) {
    return <HostPodium finished={finished} quizTitle={game.quizTitle} pin={game.pin} onExit={() => navigate('/dashboard')} onResults={() => navigate(`/reports/${game.sessionId}`)} />;
  }

  // ---------------------------------------------------------------- LOBBY
  if (phase === 'lobby') {
    return (
      <FullScreen>
        <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-5 sm:px-6 lg:px-8">
          <Logo light to="/dashboard" />
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-bold text-white/90 sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#7BE05A]" /> Lobby open
            </span>
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => setConfirm('leave')}>
              <LogOut className="h-4 w-4" /> Exit
            </Button>
          </div>
        </header>

        <main className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 pb-10 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:px-8">
          {/* Join info */}
          <section className="flex flex-col gap-5">
            <div className="rounded-4xl bg-white p-6 shadow-pop sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-widest text-primary">Hosting live</p>
                  <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{game.quizTitle}</h1>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1.5 text-xs font-bold text-muted">
                  <Eye className="h-3.5 w-3.5" /> {game.questionCount} {game.questionCount === 1 ? 'question' : 'questions'} · {formatClock(game.totalTimeSec * 1000)} max
                </span>
              </div>

              <div className="mt-6 rounded-3xl bg-gradient-to-br from-primary-50 via-white to-primary-50 p-5 text-center sm:p-6">
                <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Game PIN</p>
                <p className="mt-2 select-all text-5xl font-extrabold tracking-[0.18em] text-primary sm:text-6xl" aria-label={`Game PIN ${game.pin}`}>
                  {formatPin(game.pin)}
                </p>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-sm font-extrabold text-ink">How to join</p>
                  <ol className="mt-2 space-y-1.5 text-sm text-muted">
                    <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-extrabold text-primary">1</span> Open <span className="font-bold text-ink">{window.location.host}/join</span> on your phone or laptop.</li>
                    <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-extrabold text-primary">2</span> Enter the PIN <span className="font-bold text-ink">{game.pin}</span>.</li>
                    <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[11px] font-extrabold text-primary">3</span> Pick a nickname and avatar, then wait in the lobby.</li>
                  </ol>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={copyLink}>
                      <Copy className="h-4 w-4" /> Copy join link
                    </Button>
                    <a href={joinUrl} target="_blank" rel="noreferrer noopener">
                      <Button variant="soft" size="sm">
                        <ExternalLink className="h-4 w-4" /> Open join page
                      </Button>
                    </a>
                    {quiz && (
                      <Button variant="soft" size="sm" onClick={() => setPreviewOpen(true)}>
                        <Eye className="h-4 w-4" /> Preview quiz
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-center gap-2 rounded-3xl border border-primary-100 bg-white p-3">
                  {qr ? (
                    <img src={qr} alt={`QR code to join game ${game.pin}`} className="h-36 w-36 rounded-xl sm:h-40 sm:w-40" />
                  ) : (
                    <div className="flex h-36 w-36 items-center justify-center rounded-xl bg-canvas text-muted sm:h-40 sm:w-40">
                      <QrCode className="h-8 w-8" />
                    </div>
                  )}
                  <p className="text-[11px] font-bold text-muted">Scan to join</p>
                </div>
              </div>
            </div>

            {!connected && (
              <div className="flex items-center gap-2 rounded-2xl bg-amber-400/20 px-4 py-3 text-sm font-semibold text-amber-100 ring-1 ring-amber-300/30">
                <Loader2 className="h-4 w-4 animate-spin" /> Reconnecting to the game server...
              </div>
            )}
          </section>

          {/* Lobby players */}
          <section className="flex min-h-[420px] flex-col rounded-4xl bg-white p-5 shadow-pop sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary-50 text-primary">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-base font-extrabold">Players</p>
                  <p className="text-xs text-muted">They appear here the moment they join.</p>
                </div>
              </div>
              <span className="inline-flex items-center rounded-full bg-primary-50 px-3.5 py-1.5 text-sm font-extrabold text-primary">{players.length}</span>
            </div>

            <div className="scrollbar-thin mt-5 grid max-h-[46vh] flex-1 auto-rows-min grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              <AnimatePresence initial={false}>
                {players.map((p) => (
                  <motion.div
                    key={p.id}
                    layout
                    initial={{ opacity: 0, scale: 0.85, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ type: 'spring', stiffness: 350, damping: 26 }}
                    className="group flex items-center gap-2.5 rounded-2xl border border-primary-100/80 bg-canvas/70 px-3 py-2.5"
                  >
                    <Avatar avatar={p.avatar} name={p.nickname} size="sm" className={!p.connected ? 'opacity-40 grayscale' : ''} />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.nickname}</span>
                    {!p.connected && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-[#9a7200]">Away</span>}
                    <button
                      type="button"
                      onClick={() => emit('host:remove-player', { playerId: p.id })}
                      className="rounded-lg p-1.5 text-muted opacity-60 transition hover:bg-red-50 hover:text-danger group-hover:opacity-100"
                      aria-label={`Remove ${p.nickname}`}
                      title="Remove player"
                    >
                      <UserX className="h-4 w-4" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
              {players.length === 0 && (
                <div className="col-span-full flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-primary-100 px-5 py-10 text-center">
                  <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary">
                    <Gamepad2 className="h-7 w-7" />
                  </motion.div>
                  <p className="mt-4 text-sm font-extrabold">Waiting for players...</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">Share the PIN <span className="font-bold text-ink">{game.pin}</span> or the join link. Start the game when everyone is in.</p>
                </div>
              )}
            </div>

            <div className="mt-5 space-y-2">
              <Button
                size="lg"
                className="h-14 w-full text-base"
                disabled={players.length === 0}
                onClick={() => emit('host:start')}
              >
                <PlayCircle className="h-5 w-5" /> Start Game
              </Button>
              <p className="text-center text-xs text-muted">
                {players.length === 0 ? 'At least one player must join before you can start.' : `${players.length} ${players.length === 1 ? 'player is' : 'players are'} ready. The game starts for everyone at the same time.`}
              </p>
            </div>
          </section>
        </main>

        {/* Preview modal */}
        <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={quiz?.title || 'Quiz preview'} description="A quick look at the questions in this quiz." size="lg">
          {quiz?.questions?.length ? (
            <div className="space-y-3">
              {quiz.questions.map((q, i) => {
                const meta = questionTypeMeta(q.type);
                return (
                  <div key={q.id} className="rounded-2xl border border-primary-100 bg-canvas/60 p-4">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary text-[11px] font-extrabold text-white">{i + 1}</span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-primary">{meta.label}</span>
                      <span className="text-[11px] font-semibold text-muted">{q.timeLimit}s · {q.points === 2000 ? 'Double points' : q.points === 0 ? 'No points' : '1000 pts'}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm font-bold">{q.text}</p>
                    {q.type !== 'SLIDE' && q.type !== 'SHORT_ANSWER' && q.type !== 'OPEN_ENDED' && q.type !== 'WORD_CLOUD' && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {q.options.map((o) => (
                          <span key={o.id} className={`rounded-lg px-2 py-1 text-xs font-semibold ${o.isCorrect && (q.type === 'QUIZ' || q.type === 'TRUE_FALSE') ? 'bg-success/15 text-success' : 'bg-white text-ink/75'}`}>
                            {o.text}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          )}
        </Modal>

        <ConfirmDialog
          open={confirm === 'leave'}
          onClose={() => setConfirm(null)}
          onConfirm={() => navigate('/library')}
          title="Leave the lobby?"
          message="The game room will close for players who have not joined yet. You can host the quiz again at any time."
          confirmLabel="Leave lobby"
        />
      </FullScreen>
    );
  }

  // ---------------------------------------------------------------- QUESTION / ENDED
  const q = question?.question || null;
  const meta = q ? questionTypeMeta(q.type) : null;
  const endedQ = ended ? questionTypeMeta(ended.type) : null;
  const totalPlayers = players.length;
  const progressPct = totalPlayers > 0 ? Math.round((answeredCount / totalPlayers) * 100) : 0;

  const endQuestion = () => {
    if (q?.type === 'SLIDE') pendingAdvance.current = true;
    emit('host:end-question');
  };

  return (
    <FullScreen>
      {/* Header */}
      <header className="relative z-20 border-b border-white/10 bg-primary-800/70 backdrop-blur-lg">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Logo light compact to="/dashboard" />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-white">{game.quizTitle}</p>
              <p className="text-xs font-semibold text-white/60">PIN {game.pin}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!connected && (
              <span className="hidden items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1.5 text-xs font-bold text-amber-100 sm:inline-flex">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reconnecting
              </span>
            )}
            {phase === 'question' && !ended && (
              <>
                {!paused ? (
                  <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={() => emit('host:pause')}>
                    <Pause className="h-4 w-4" /> Pause
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" className="bg-[#F5C542] text-ink hover:bg-[#e6b32e]" onClick={() => emit('host:resume')}>
                    <Play className="h-4 w-4" /> Resume
                  </Button>
                )}
              </>
            )}
            <Button variant="ghost" size="sm" className="text-white hover:bg-red-500/20 hover:text-white" onClick={() => setConfirm('end-game')}>
              <Trash2 className="h-4 w-4" /> <span className="hidden sm:inline">End game</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {/* ============ ACTIVE QUESTION ============ */}
        {phase === 'question' && q && meta && !ended && !paused && (
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <section className="space-y-4">
              <div className="rounded-4xl bg-white p-6 shadow-pop sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-primary px-3 py-1 text-xs font-extrabold text-white">Question {question!.number} of {question!.total}</span>
                    <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary">{meta.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {q.points > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FCF5E0] px-3 py-1 text-xs font-extrabold text-[#9a7200]">
                        <Zap className="h-3.5 w-3.5" fill="currentColor" /> {q.points === 2000 ? 'Double points · 2000' : 'Standard · 1000 pts'}
                      </span>
                    ) : (
                      <span className="rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-muted">No points</span>
                    )}
                    {q.type !== 'SLIDE' && (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-extrabold tabular-nums ${remainingMs / totalMs > 0.25 ? 'bg-primary-50 text-primary' : 'bg-red-50 text-danger'}`}>
                        <Timer className="h-4 w-4" /> {Math.ceil(remainingMs / 1000)}s
                      </span>
                    )}
                  </div>
                </div>
                <h1 className="text-balance mt-5 whitespace-pre-wrap text-center text-2xl font-extrabold leading-snug sm:text-4xl">{q.text}</h1>
                {q.imageUrl && <img src={q.imageUrl} alt="" className="mx-auto mt-5 max-h-[300px] rounded-2xl object-contain" />}
                {q.type === 'QUIZ' && q.multi && <p className="mt-3 text-center text-sm font-bold text-primary">Multiple answers are correct — players select all that apply.</p>}
                {q.type === 'SLIDE' && (
                  <div className="mt-5 flex justify-center">
                    <Button size="lg" onClick={endQuestion}>
                      Continue <ChevronRight className="h-5 w-5" />
                    </Button>
                  </div>
                )}
              </div>

              {/* Answer tiles with live counts */}
              {(q.type === 'QUIZ' || q.type === 'TRUE_FALSE' || q.type === 'POLL') && (
                <div className={`grid gap-3 ${q.type === 'TRUE_FALSE' ? 'grid-cols-2' : q.options.length % 2 === 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'}`}>
                  {q.options.map((opt, i) => {
                    const style = ANSWER_STYLES[i % 4]!;
                    const Icon = shapeIcons[i % 4]!;
                    const count = liveCounts[opt.id] || 0;
                    const pct = totalPlayers > 0 ? Math.round((count / totalPlayers) * 100) : 0;
                    return (
                      <div key={opt.id} className={`relative overflow-hidden rounded-3xl ${style.bg} p-4 text-white shadow-card`}>
                        <div className="relative z-10 flex items-center gap-3">
                          <Icon className="h-6 w-6 shrink-0 opacity-90" fill="currentColor" />
                          <span className="flex-1 text-base font-extrabold leading-tight sm:text-lg">{opt.text}</span>
                          <span className="flex h-9 min-w-9 items-center justify-center rounded-xl bg-black/20 px-2 text-sm font-extrabold">{count}</span>
                        </div>
                        <div className="relative z-10 mt-3 h-2 overflow-hidden rounded-full bg-black/20">
                          <motion.div className="h-full rounded-full bg-white" animate={{ width: `${pct}%` }} transition={{ duration: 0.3 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {q.type === 'PUZZLE' && (
                <div className="rounded-4xl bg-white p-5 shadow-card">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Items to arrange</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {q.options.map((o) => (
                      <span key={o.id} className="rounded-xl bg-canvas px-3 py-2 text-sm font-bold">{o.text}</span>
                    ))}
                  </div>
                </div>
              )}

              {q.type === 'SHORT_ANSWER' && (
                <div className="rounded-4xl bg-white p-5 shadow-card">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Accepted answers</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(quiz?.questions?.find((x) => x.id === q.id)?.acceptedAnswers || []).map((a) => (
                      <span key={a} className="rounded-xl bg-success/10 px-3 py-2 text-sm font-bold text-success">{a}</span>
                    ))}
                  </div>
                </div>
              )}

              {(q.type === 'WORD_CLOUD' || q.type === 'OPEN_ENDED') && (
                <div className="rounded-4xl bg-white p-5 shadow-card">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted">{q.type === 'WORD_CLOUD' ? 'Live words' : 'Live responses'}</p>
                  {distribution.length === 0 ? (
                    <p className="mt-3 text-sm text-muted">Responses will appear here as players send them.</p>
                  ) : q.type === 'WORD_CLOUD' ? (
                    <LiveWordCloud items={distribution} />
                  ) : (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {distribution.map((d, i) => (
                        <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink/85">
                          {d.label}
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Right column: response counter, controls, leaderboard */}
            <aside className="space-y-4">
              <div className="rounded-4xl bg-white p-6 text-center shadow-pop">
                <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Answers received</p>
                <p className="mt-2 text-5xl font-extrabold text-primary">
                  {answeredCount}
                  <span className="text-2xl text-muted"> / {totalPlayers}</span>
                </p>
                <div className="mt-4 h-3 overflow-hidden rounded-full bg-primary-50">
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-secondary" animate={{ width: `${progressPct}%` }} transition={{ duration: 0.35 }} />
                </div>
                <p className="mt-2 text-xs font-semibold text-muted">{progressPct}% of players have answered</p>
                {q.type !== 'SLIDE' && q.type !== 'OPEN_ENDED' && q.type !== 'WORD_CLOUD' && (
                  <p className="mt-1 text-xs text-muted">The question closes automatically when everyone answers.</p>
                )}
              </div>

              {phase === 'question' && (
                <div className="space-y-2">
                  {q.type !== 'SLIDE' && (
                    <Button size="lg" variant="secondary" className="h-13 w-full bg-white text-base text-primary hover:bg-primary-50" onClick={endQuestion}>
                      Show results <ChevronRight className="h-5 w-5" />
                    </Button>
                  )}
                  {answeredCount === 0 && q.type !== 'SLIDE' && (
                    <p className="text-center text-xs text-white/65">End the question early to show the answer and leaderboard.</p>
                  )}
                </div>
              )}

              {leaderboard.length > 0 && (
                <div className="rounded-4xl bg-white p-5 shadow-card">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Top players</p>
                  <MiniLeaderboard entries={leaderboard} />
                </div>
              )}
            </aside>
          </div>
        )}

        {/* ============ PAUSED ============ */}
        {phase === 'question' && paused && !ended && (
          <div className="mx-auto mt-6 max-w-lg rounded-4xl bg-white p-8 text-center shadow-pop">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-[#9a7200]">
              <Pause className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold">Game paused</h2>
            <p className="mt-2 text-sm text-muted">Players see a pause screen. The timer stopped with {formatClock(pausedRemainingMs)} left.</p>
            <Button size="lg" className="mt-5 h-13 w-full bg-[#F5C542] text-base text-ink hover:bg-[#e6b32e]" onClick={() => emit('host:resume')}>
              <Play className="h-5 w-5" /> Resume game
            </Button>
          </div>
        )}

        {/* ============ QUESTION ENDED (results) ============ */}
        {phase === 'ended' && ended && endedQ && (
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <section className="space-y-4">
              <div className="rounded-4xl bg-white p-6 shadow-pop sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="rounded-full bg-primary px-3 py-1 text-xs font-extrabold text-white">
                    Question {ended.number} of {ended.total}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="rounded-full bg-primary-50 px-3 py-1 text-primary">{ended.stats.answered} answered</span>
                    <span className="rounded-full bg-green-50 px-3 py-1 text-success">{ended.stats.correct} correct</span>
                    {ended.type !== 'SLIDE' && (
                      <span className="rounded-full bg-canvas px-3 py-1 text-muted">
                        {ended.stats.graded > 0 ? `${Math.round((ended.stats.correct / ended.stats.graded) * 100)}% accuracy` : 'Not graded'}
                      </span>
                    )}
                  </div>
                </div>
                <h1 className="text-balance mt-4 whitespace-pre-wrap text-center text-xl font-extrabold leading-snug sm:text-3xl">{ended.questionText}</h1>

                {/* Options with correctness + distribution */}
                {(ended.type === 'QUIZ' || ended.type === 'TRUE_FALSE' || ended.type === 'POLL') && (
                  <div className={`mt-6 grid gap-3 ${ended.type === 'TRUE_FALSE' ? 'grid-cols-1 sm:grid-cols-2' : ended.distribution.length % 2 === 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'}`}>
                    {ended.distribution.map((d, i) => {
                      const style = ANSWER_STYLES[i % 4]!;
                      const Icon = shapeIcons[i % 4]!;
                      const pct = ended.stats.answered > 0 ? Math.round((d.count / ended.stats.answered) * 100) : 0;
                      const dim = ended.type !== 'POLL' && !d.isCorrect;
                      return (
                        <div key={d.optionId || i} className={`relative overflow-hidden rounded-3xl ${style.bg} p-4 text-white shadow-card transition ${dim ? 'opacity-60' : 'ring-4 ring-white/70'}`}>
                          <div className="relative z-10 flex items-center gap-3">
                            {d.isCorrect && ended.type !== 'POLL' ? (
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-success"><Check className="h-4 w-4" strokeWidth={3} /></span>
                            ) : (
                              <Icon className="h-5 w-5 shrink-0 opacity-90" fill="currentColor" />
                            )}
                            <span className="flex-1 text-base font-extrabold leading-tight">{d.label}</span>
                            <span className="text-right">
                              <span className="block text-2xl font-extrabold leading-none">{d.count}</span>
                              <span className="text-[11px] font-bold text-white/80">{pct}%</span>
                            </span>
                          </div>
                          <div className="relative z-10 mt-3 h-2 overflow-hidden rounded-full bg-black/20">
                            <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.5, delay: i * 0.05 }} className="h-full rounded-full bg-white" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {ended.type === 'PUZZLE' && (
                  <div className="mt-6 rounded-3xl bg-success/10 p-5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-success">Correct order</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {(q?.options || []).length
                        ? ended.correctOrder.map((id, i) => (
                            <span key={id} className="inline-flex items-center gap-2">
                              <span className="rounded-xl bg-white px-3 py-2 text-sm font-bold shadow-soft">
                                <span className="mr-1.5 text-primary">{i + 1}.</span>
                                {q!.options.find((o) => o.id === id)?.text}
                              </span>
                              {i < ended.correctOrder.length - 1 && <ChevronRight className="h-4 w-4 text-success" />}
                            </span>
                          ))
                        : ended.correctOrder.map((id, i) => (
                            <span key={id} className="rounded-xl bg-white px-3 py-2 text-sm font-bold shadow-soft">{i + 1}</span>
                          ))}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {ended.distribution.map((d, i) => (
                        <div key={i} className={`rounded-2xl px-4 py-3 ${d.isCorrect ? 'bg-white' : 'bg-white/60'}`}>
                          <p className="text-2xl font-extrabold text-ink">{d.count}</p>
                          <p className="text-xs font-bold text-muted">{d.label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ended.type === 'SHORT_ANSWER' && (
                  <div className="mt-6 space-y-3">
                    <div className="rounded-3xl bg-success/10 p-5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-success">Accepted answers</p>
                      <p className="mt-1 text-lg font-extrabold text-ink">{ended.acceptedAnswers.join(' / ') || '-'}</p>
                    </div>
                    {ended.distribution.length > 0 && (
                      <div className="rounded-3xl bg-canvas p-5">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Most common answers</p>
                        <div className="mt-3 space-y-2">
                          {ended.distribution.map((d, i) => {
                            const pct = ended.stats.answered > 0 ? Math.round((d.count / ended.stats.answered) * 100) : 0;
                            return (
                              <div key={i}>
                                <div className="mb-1 flex justify-between text-sm font-bold"><span>{d.label}</span><span className="text-muted">{d.count}</span></div>
                                <div className="h-2.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {ended.type === 'WORD_CLOUD' && (
                  <div className="mt-6 rounded-3xl bg-canvas p-5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Word cloud · {ended.stats.answered} {ended.stats.answered === 1 ? 'response' : 'responses'}</p>
                    {ended.distribution.length ? <LiveWordCloud items={ended.distribution} big /> : <p className="mt-3 text-sm text-muted">No words were submitted.</p>}
                  </div>
                )}

                {ended.type === 'OPEN_ENDED' && (
                  <div className="mt-6 rounded-3xl bg-canvas p-5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Responses · {ended.stats.answered}</p>
                    {ended.distribution.length ? (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {ended.distribution.map((d, i) => (
                          <div key={i} className="rounded-2xl bg-white px-4 py-3 text-sm leading-relaxed text-ink/85 shadow-soft">{d.label}</div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted">No responses were submitted.</p>
                    )}
                  </div>
                )}

                {ended.explanation && (
                  <div className="mt-4 rounded-3xl bg-primary-50 p-5">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Explanation</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink/85">{ended.explanation}</p>
                  </div>
                )}
              </div>

              {/* Leaderboard */}
              <div className="rounded-4xl bg-white p-6 shadow-pop">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FCF5E0] text-[#9a7200]"><Trophy className="h-5 w-5" /></span>
                    <div>
                      <p className="text-base font-extrabold">Leaderboard</p>
                      <p className="text-xs text-muted">Top {ended.leaderboard.length} of {ended.stats.totalPlayers} {ended.stats.totalPlayers === 1 ? 'player' : 'players'}</p>
                    </div>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <AnimatePresence initial={false}>
                    {ended.leaderboard.map((entry) => (
                      <motion.div
                        key={entry.playerId}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex items-center gap-3 rounded-2xl bg-canvas px-4 py-3"
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${entry.rank === 1 ? 'bg-[#F5C542] text-ink' : entry.rank === 2 ? 'bg-[#D9DCE5] text-ink' : entry.rank === 3 ? 'bg-[#E8B48A] text-ink' : 'bg-white text-muted'}`}>
                          {entry.rank}
                        </span>
                        <Avatar avatar={entry.avatar} name={entry.nickname} size="sm" />
                        <span className="flex-1 truncate text-sm font-extrabold">{entry.nickname}</span>
                        {entry.rankChange > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-green-50 px-2 py-0.5 text-xs font-extrabold text-success">
                            <ArrowUp className="h-3.5 w-3.5" strokeWidth={3} /> {entry.rankChange}
                          </span>
                        )}
                        {entry.rankChange < 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-extrabold text-danger">
                            <ArrowDown className="h-3.5 w-3.5" strokeWidth={3} /> {Math.abs(entry.rankChange)}
                          </span>
                        )}
                        <span className="w-20 text-right text-base font-extrabold text-primary">{formatNumber(entry.score)}</span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                  {ended.leaderboard.length === 0 && <p className="rounded-2xl bg-canvas px-4 py-6 text-center text-sm text-muted">No players to rank yet.</p>}
                </div>
              </div>
            </section>

            <aside className="space-y-4">
              <div className="rounded-4xl bg-white p-6 shadow-pop lg:sticky lg:top-24">
                <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Up next</p>
                <h2 className="mt-1 text-xl font-extrabold">{ended.isLast ? 'Final results are ready!' : `Question ${ended.number + 1} of ${ended.total}`}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {ended.isLast
                    ? 'Show the podium to crown your winners and save the report.'
                    : 'Players can see their result now. Continue when you are ready.'}
                </p>
                <Button size="lg" className="mt-5 h-14 w-full text-base" onClick={() => emit('host:next-question')}>
                  {ended.isLast ? (
                    <>
                      Show final results <Trophy className="h-5 w-5" />
                    </>
                  ) : (
                    <>
                      Next question <ChevronRight className="h-5 w-5" />
                    </>
                  )}
                </Button>
                {!ended.isLast && (
                  <Button variant="ghost" className="mt-2 w-full text-danger hover:bg-red-50 hover:text-danger" onClick={() => setConfirm('end-game')}>
                    <Trash2 className="h-4 w-4" /> End game early
                  </Button>
                )}
              </div>

              <div className="rounded-4xl bg-white/10 p-5 text-white ring-1 ring-white/15 backdrop-blur-sm">
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/70">Session tip</p>
                <p className="mt-1.5 text-sm leading-relaxed text-white/85">Pause any time during a question if you need to explain something. Scores are stored on the server, so a refresh never loses progress.</p>
              </div>
            </aside>
          </div>
        )}
      </main>

      <ConfirmDialog
        open={confirm === 'end-game'}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          emit('host:end');
        }}
        title="End the game now?"
        message="The game will finish for all players and the current standings will be saved as a report."
        confirmLabel="End game"
      />
    </FullScreen>
  );
}

// ================================================================ helpers
function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary">
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-20" />
      <div className="pointer-events-none absolute -left-24 top-10 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#D89E00]/20 blur-3xl" />
      {children}
    </div>
  );
}

function LiveWordCloud({ items, big = false }: { items: DistributionItem[]; big?: boolean }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const palette = ['text-primary', 'text-[#1368CE]', 'text-[#E21B3C]', 'text-[#26890C]', 'text-[#9a7200]', 'text-secondary', 'text-ink'];
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-2 ${big ? 'mt-5 min-h-[140px]' : 'mt-4'}`}>
      {items.map((item, i) => (
        <motion.span
          key={item.label + i}
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          className={`font-extrabold leading-none ${palette[i % palette.length]}`}
          style={{ fontSize: `${Math.round((big ? 18 : 15) + (item.count / max) * (big ? 36 : 24))}px` }}
        >
          {item.label}
        </motion.span>
      ))}
    </div>
  );
}

function MiniLeaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <div className="mt-3 space-y-1.5">
      {entries.slice(0, 5).map((entry) => (
        <div key={entry.playerId} className="flex items-center gap-2.5 rounded-xl bg-canvas px-3 py-2">
          <span className="w-4 text-center text-xs font-extrabold text-muted">{entry.rank}</span>
          <Avatar avatar={entry.avatar} name={entry.nickname} size="xs" />
          <span className="flex-1 truncate text-sm font-bold">{entry.nickname}</span>
          {entry.rankChange > 0 && <ArrowUp className="h-3.5 w-3.5 text-success" strokeWidth={3} />}
          {entry.rankChange < 0 && <ArrowDown className="h-3.5 w-3.5 text-danger" strokeWidth={3} />}
          <span className="text-sm font-extrabold text-primary">{formatNumber(entry.score)}</span>
        </div>
      ))}
    </div>
  );
}

function HostPodium({ finished, quizTitle, pin, onExit, onResults }: { finished: GameFinishedPayload; quizTitle: string; pin: string; onExit: () => void; onResults: () => void }) {
  const podium = (finished.podium?.length ? finished.podium : finished.leaderboard.slice(0, 3)).slice(0, 3);
  const [first, second, third] = podium;

  const place = (entry: LeaderboardEntry | undefined, height: string, medal: string, delay: number, big = false) => {
    if (!entry) return <div className="flex-1" />;
    return (
      <motion.div initial={{ opacity: 0, y: 70 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, type: 'spring', stiffness: 150, damping: 18 }} className="flex flex-1 flex-col items-center justify-end">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: delay + 0.15, type: 'spring', stiffness: 240, damping: 14 }} className="relative">
          {big && <Crown className="absolute -top-11 left-1/2 h-9 w-9 -translate-x-1/2 text-[#F5C542]" fill="currentColor" />}
          <Avatar avatar={entry.avatar} name={entry.nickname} size={big ? 'xl' : 'lg'} ring />
        </motion.div>
        <p className={`mt-2 max-w-[150px] truncate text-center font-extrabold text-white ${big ? 'text-xl' : 'text-sm'}`}>{entry.nickname}</p>
        <p className="text-xs font-bold text-white/70">{formatNumber(entry.score)} pts</p>
        <div className={`mt-2 flex w-full flex-col items-center justify-center rounded-t-3xl ${medal} ${height} shadow-pop`}>
          <span className={`font-extrabold text-ink ${big ? 'text-6xl' : 'text-4xl'}`}>{entry.rank}</span>
          {big && <Medal className="mt-1 h-6 w-6 text-ink/60" />}
        </div>
      </motion.div>
    );
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-primary-800 via-[#2a0d5c] to-[#160633] text-white">
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-20" />
      <div className="pointer-events-none absolute -left-24 top-10 h-96 w-96 rounded-full bg-primary/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-40 h-[28rem] w-[28rem] rounded-full bg-[#D89E00]/20 blur-3xl" />

      <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-6 sm:px-6">
        <div className="flex items-center justify-between">
          <Logo light to="/dashboard" />
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white" onClick={onExit}>
            <LogOut className="h-4 w-4" /> Exit
          </Button>
        </div>

        <div className="mt-6 text-center">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs font-extrabold uppercase tracking-[0.3em] text-[#F5C542]">
            Final podium
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-2 text-4xl font-extrabold sm:text-6xl">
            Game over!
          </motion.h1>
          <p className="mt-2 text-sm font-semibold text-white/70">{quizTitle} · PIN {pin}</p>
        </div>

        {finished.summary && (
          <div className="mx-auto mt-6 grid max-w-xl grid-cols-3 gap-3">
            {[
              { label: 'Players', value: formatNumber(finished.summary.totalPlayers), icon: Users },
              { label: 'Avg score', value: formatNumber(finished.summary.averageScore), icon: Zap },
              { label: 'Avg accuracy', value: `${finished.summary.averageAccuracy}%`, icon: Check },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-2xl bg-white/10 px-3 py-3 text-center ring-1 ring-white/15 backdrop-blur-sm">
                <Icon className="mx-auto h-4 w-4 text-[#F5C542]" />
                <p className="mt-1 text-xl font-extrabold">{value}</p>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">{label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Podium */}
        <div className="mx-auto mt-12 flex max-w-2xl items-end justify-center gap-2 sm:gap-5">
          {place(second, 'h-28 sm:h-36', 'bg-gradient-to-b from-[#E3E6EE] to-[#B9BECC]', 0.35)}
          {place(first, 'h-44 sm:h-56', 'bg-gradient-to-b from-[#FFE066] to-[#F5C542]', 0.15, true)}
          {place(third, 'h-20 sm:h-24', 'bg-gradient-to-b from-[#F0C29E] to-[#D99562]', 0.5)}
        </div>

        {/* Leaderboard */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75 }} className="mx-auto mt-8 max-w-2xl rounded-4xl bg-white p-5 text-ink shadow-pop sm:p-6">
          <h2 className="text-base font-extrabold">Final leaderboard</h2>
          <div className="scrollbar-thin mt-4 max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {finished.leaderboard.map((entry, i) => (
              <motion.div
                key={entry.playerId}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.8 + i * 0.035 }}
                className="flex items-center gap-3 rounded-2xl bg-canvas px-4 py-2.5"
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${entry.rank === 1 ? 'bg-[#F5C542] text-ink' : entry.rank === 2 ? 'bg-[#D9DCE5] text-ink' : entry.rank === 3 ? 'bg-[#E8B48A] text-ink' : 'bg-white text-muted'}`}>
                  {entry.rank}
                </span>
                <Avatar avatar={entry.avatar} name={entry.nickname} size="sm" />
                <span className="flex-1 truncate text-sm font-bold">{entry.nickname}</span>
                <span className="text-sm font-extrabold text-primary">{formatNumber(entry.score)}</span>
              </motion.div>
            ))}
            {finished.leaderboard.length === 0 && <p className="rounded-2xl bg-canvas px-4 py-6 text-center text-sm text-muted">No players joined this game.</p>}
          </div>
        </motion.div>

        <div className="mx-auto mt-7 flex max-w-2xl flex-col justify-center gap-3 sm:flex-row">
          <Button size="lg" className="h-14 bg-white px-7 text-base text-primary hover:bg-primary-50" onClick={onResults}>
            <Trophy className="h-5 w-5" /> View Full Results
          </Button>
          <Button size="lg" variant="outline" className="h-14 border-2 border-white/35 bg-transparent px-7 text-base text-white hover:border-white hover:bg-white/10" onClick={onExit}>
            Back to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
