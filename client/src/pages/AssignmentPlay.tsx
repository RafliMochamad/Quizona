import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Diamond,
  HelpCircle,
  Loader2,
  Minus,
  Send,
  Sparkles,
  Square,
  Timer,
  Triangle,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button, Spinner } from '../components/ui';
import { assignmentApi, type AssignmentCodeInfo } from '../services/api';
import type { AssignmentReviewItem, ParticipantState, PublicQuestion } from '../types';
import { ANSWER_STYLES, questionTypeMeta } from '../utils/constants';
import { getErrorMessage, shuffle } from '../utils/format';

type Stage = 'loading' | 'error' | 'intro' | 'playing' | 'completed';

const storageKey = (code: string) => `quizora_assignment_${code.toUpperCase()}`;
const shapeIcons = [Triangle, Diamond, Circle, Square];

function readToken(code: string): string | null {
  try {
    const raw = sessionStorage.getItem(storageKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; at?: number };
    if (!parsed.token) return null;
    // Ignore very old tokens (older than 7 days).
    if (parsed.at && Date.now() - parsed.at > 7 * 24 * 60 * 60 * 1000) return null;
    return parsed.token;
  } catch {
    return null;
  }
}
function writeToken(code: string, token: string) {
  try {
    sessionStorage.setItem(storageKey(code), JSON.stringify({ token, at: Date.now() }));
  } catch {
    /* ignore */
  }
}
function clearToken(code: string) {
  try {
    sessionStorage.removeItem(storageKey(code));
  } catch {
    /* ignore */
  }
}

function answerText(q: AssignmentReviewItem, answer: AssignmentReviewItem['yourAnswer']): string {
  if (!answer) return 'No answer';
  const labels = q.optionLabels || {};
  if (answer.selectedOptionIds?.length) return answer.selectedOptionIds.map((id) => labels[id] || 'Unknown option').join(', ');
  if (answer.order?.length) return answer.order.map((id) => labels[id] || '?').join(' → ');
  if (answer.text) return answer.text;
  return 'No answer';
}

export default function AssignmentPlay() {
  const { code = '' } = useParams();
  const upperCode = code.toUpperCase();
  const navigate = useNavigate();

  const [stage, setStage] = useState<Stage>('loading');
  const [info, setInfo] = useState<AssignmentCodeInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [participant, setParticipant] = useState<ParticipantState | null>(null);
  const [token, setToken] = useState<string | null>(() => readToken(code));
  const [nickname, setNickname] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const loadParticipant = useCallback(
    async (t: string) => {
      const state = await assignmentApi.getParticipant(t);
      setParticipant(state);
      setStage(state.status === 'COMPLETED' ? 'completed' : 'playing');
    },
    [],
  );

  // Boot: load assignment info and resume an existing attempt if a token exists.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await assignmentApi.getByCode(upperCode);
        if (cancelled) return;
        setInfo(res);
        const existing = token || readToken(upperCode);
        if (existing) {
          try {
            await loadParticipant(existing);
            if (!cancelled) setToken(existing);
            return;
          } catch (err) {
            // Expired or invalid token -> start fresh.
            if ((err as { status?: number })?.status === 404) {
              clearToken(upperCode);
              if (!cancelled) setToken(null);
            }
          }
        }
        if (!cancelled) setStage('intro');
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(getErrorMessage(err));
        setStage('error');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upperCode]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = nickname.trim().replace(/\s+/g, ' ');
    if (!name) {
      setJoinError('Enter a nickname first.');
      return;
    }
    if (name.length > 20) {
      setJoinError('Nickname must be 20 characters or less.');
      return;
    }
    if (!/^[\w .-]+$/.test(name)) {
      setJoinError('Use only letters, numbers, spaces, dots, underscores and dashes.');
      return;
    }
    setJoinError(null);
    setJoining(true);
    try {
      const res = await assignmentApi.join(upperCode, name);
      writeToken(upperCode, res.token);
      setToken(res.token);
      await loadParticipant(res.token);
    } catch (err) {
      setJoinError(getErrorMessage(err));
    } finally {
      setJoining(false);
    }
  };

  const restart = () => {
    clearToken(upperCode);
    setToken(null);
    setParticipant(null);
    setNickname('');
    setJoinError(null);
    setStage('intro');
    // Refresh info (participant count / closed state may have changed).
    assignmentApi
      .getByCode(upperCode)
      .then(setInfo)
      .catch(() => undefined);
  };

  // ---------------------------------------------------------------- render shells
  const bg = (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary">
      <div className="bg-dots absolute inset-0 opacity-20" />
      <div className="absolute -left-24 top-10 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
      <div className="absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#D89E00]/20 blur-3xl" />
    </div>
  );

  if (stage === 'loading') {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 px-5 text-white">
        {bg}
        <Logo light />
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm font-semibold">Loading assignment...</p>
      </div>
    );
  }

  if (stage === 'error' || !info) {
    return (
      <div className="relative flex min-h-screen flex-col px-5 py-10 text-white">
        {bg}
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center">
          <div className="w-full rounded-4xl bg-white p-8 text-center text-ink shadow-pop">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-[#9a7200]">
              <HelpCircle className="h-8 w-8" />
            </div>
            <h1 className="mt-5 text-2xl font-extrabold">Assignment not found</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{errorMsg || 'Check the assignment code and try again.'}</p>
            <div className="mt-6 flex flex-col gap-2">
              <Button onClick={() => navigate('/join')}>Join a live game instead</Button>
              <Link to="/">
                <Button variant="outline" className="w-full">Back to Quizora</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (stage === 'intro') {
    return (
      <div className="relative flex min-h-screen flex-col px-5 py-8 text-white">
        {bg}
        <header className="mx-auto flex w-full max-w-lg items-center justify-between">
          <Logo light to="/" />
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">Assignment</span>
        </header>

        <main className="mx-auto flex w-full max-w-lg flex-1 items-center py-8">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full overflow-hidden rounded-4xl bg-white text-ink shadow-pop">
            <div className="relative bg-gradient-to-br from-primary-700 via-primary to-secondary p-6 text-white">
              <div className="bg-dots absolute inset-0 opacity-20" />
              <div className="relative">
                <p className="text-xs font-extrabold uppercase tracking-widest text-white/70">Self-paced quiz</p>
                <h1 className="mt-1.5 text-2xl font-extrabold leading-tight sm:text-3xl">{info.quizTitle}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-white/80">
                  <span className="inline-flex items-center gap-1"><User className="h-3.5 w-3.5" /> {info.creatorName}</span>
                  <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> {info.questionCount} {info.questionCount === 1 ? 'question' : 'questions'}</span>
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {info.participantCount} joined</span>
                </p>
              </div>
            </div>

            <div className="p-6 sm:p-7">
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1.5 text-xs font-bold text-ink">
                  <CalendarClock className="h-3.5 w-3.5 text-primary" />
                  {info.deadline ? `Due ${new Date(info.deadline).toLocaleString()}` : 'No deadline'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1.5 text-xs font-bold text-ink">
                  <Timer className="h-3.5 w-3.5 text-primary" />
                  {info.timeLimitSec ? `${Math.round(info.timeLimitSec / 60)} min time limit` : 'No time limit'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 px-3 py-1.5 text-xs font-extrabold tracking-widest text-primary">
                  Code {info.code}
                </span>
              </div>

              {info.closed ? (
                <div className="mt-5 rounded-2xl bg-red-50 px-4 py-4 text-center">
                  <p className="text-base font-extrabold text-danger">This assignment is closed</p>
                  <p className="mt-1 text-sm text-danger/80">The deadline has passed. Ask the host to reopen it or create a new assignment.</p>
                </div>
              ) : (
                <form onSubmit={join} className="mt-5" noValidate>
                  <label htmlFor="assign-nickname" className="mb-1.5 block text-sm font-bold">Choose a nickname</label>
                  <input
                    id="assign-nickname"
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      setJoinError(null);
                    }}
                    maxLength={20}
                    placeholder="e.g. CuriousOwl"
                    autoComplete="off"
                    autoFocus
                    aria-invalid={!!joinError}
                    className="h-14 w-full rounded-2xl border-2 border-primary-100 bg-canvas px-4 text-center text-lg font-bold text-ink placeholder:font-medium placeholder:text-muted/60 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-4 focus:ring-primary/10"
                  />
                  {joinError && (
                    <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-center text-sm font-semibold text-danger">
                      {joinError}
                    </p>
                  )}
                  <Button type="submit" size="lg" className="mt-4 h-14 w-full text-base" loading={joining} disabled={!nickname.trim()}>
                    Start assignment <ArrowRight className="h-5 w-5" />
                  </Button>
                  <p className="mt-3 text-center text-xs text-muted">
                    No account needed. Questions appear one at a time and each answer is graded on the server.
                  </p>
                </form>
              )}
            </div>
          </motion.div>
        </main>

        <p className="mx-auto text-center text-xs text-white/60">Powered by Quizora · You can close this page and come back later with the same nickname on this device.</p>
      </div>
    );
  }

  if (stage === 'completed' && participant) {
    return <CompletedView participant={participant} onRestart={restart} />;
  }

  if (stage === 'playing' && participant) {
    return (
      <PlayView
        participant={participant}
        token={token || ''}
        onRefresh={() => (token ? loadParticipant(token) : Promise.resolve())}
        onCompleted={(state) => {
          setParticipant(state);
          setStage('completed');
        }}
      />
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 px-5 text-white">
      {bg}
      <Spinner className="h-8 w-8 text-white" />
      <p className="text-sm font-semibold">Preparing your questions...</p>
    </div>
  );
}

// ================================================================== PLAY
function PlayView({
  participant,
  token,
  onRefresh,
  onCompleted,
}: {
  participant: ParticipantState;
  token: string;
  onRefresh: () => Promise<void>;
  onCompleted: (state: ParticipantState) => void;
}) {
  const navigate = useNavigate();
  const q = participant.question;
  const meta = q ? questionTypeMeta(q.type) : null;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [pool, setPool] = useState<{ id: string; text: string }[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [finishing, setFinishing] = useState(false);
  const questionShownAt = useRef<number>(Date.now());

  // Reset inputs whenever a new question appears.
  useEffect(() => {
    setSelectedIds([]);
    setOrderedIds([]);
    setTextAnswer('');
    setErrorMsg(null);
    setSubmitting(false);
    questionShownAt.current = Date.now();
    if (q?.type === 'PUZZLE') {
      // Never show puzzle items in their correct order.
      setPool(shuffle(q.options.map((o) => ({ id: o.id, text: o.text }))));
    } else {
      setPool([]);
    }
  }, [q?.id, q?.type]);

  // Overall time limit countdown.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const limitSec = participant.timeLimitSec || null;
  const startedMs = new Date(participant.startedAt).getTime();
  const overallLeftSec = limitSec ? Math.max(0, limitSec - Math.floor((now - startedMs) / 1000)) : null;

  // Auto-submit when the overall time runs out.
  useEffect(() => {
    if (overallLeftSec !== 0 || finishing) return;
    setFinishing(true);
    (async () => {
      try {
        await assignmentApi.complete(token);
        const state = await assignmentApi.getParticipant(token);
        onCompleted(state);
      } catch (err) {
        setErrorMsg(getErrorMessage(err));
        setFinishing(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overallLeftSec]);

  const questionLimitMs = (q?.timeLimit || 20) * 1000;
  const elapsedMs = Math.max(0, now - questionShownAt.current);
  const scoringLeftMs = Math.max(0, questionLimitMs - elapsedMs);
  const scoringExpired = elapsedMs > questionLimitMs;

  const graded = q ? ['QUIZ', 'TRUE_FALSE', 'PUZZLE', 'SHORT_ANSWER'].includes(q.type) : false;

  const buildAnswer = (): { answer: { selectedOptionIds?: string[]; text?: string; order?: string[] }; label: string } | null => {
    if (!q) return null;
    if (q.type === 'QUIZ' || q.type === 'POLL') {
      if (selectedIds.length === 0) return null;
      return { answer: { selectedOptionIds: selectedIds }, label: q.options.filter((o) => selectedIds.includes(o.id)).map((o) => o.text).join(', ') };
    }
    if (q.type === 'TRUE_FALSE') {
      if (selectedIds.length !== 1) return null;
      return { answer: { selectedOptionIds: selectedIds.slice(0, 1) }, label: q.options.find((o) => o.id === selectedIds[0])?.text || '' };
    }
    if (q.type === 'PUZZLE') {
      if (orderedIds.length !== q.options.length) return null;
      return { answer: { order: orderedIds }, label: orderedIds.map((id) => q.options.find((o) => o.id === id)?.text || '').join(' → ') };
    }
    const t = textAnswer.trim();
    if (!t) return null;
    return { answer: { text: t }, label: t };
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!q || submitting) return;
    const built = buildAnswer();
    if (!built) {
      setErrorMsg(
        q.type === 'QUIZ' && q.multi ? 'Select at least one answer.' : q.type === 'PUZZLE' ? 'Arrange all items before submitting.' : q.type === 'QUIZ' || q.type === 'POLL' || q.type === 'TRUE_FALSE' ? 'Select an answer first.' : 'Type your answer first.',
      );
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await assignmentApi.submitAnswer(token, { questionId: q.id, elapsedMs: Date.now() - questionShownAt.current, answer: built.answer });
      if (res.result.isCorrect === true) toast.success(`Correct! +${res.result.points} points`);
      else if (res.result.isCorrect === false) toast.message('Answer recorded', { description: `The correct answer is shown at the end. +0 points.` });
      else toast.success('Response recorded');
      if (res.completed) {
        const state = await assignmentApi.getParticipant(token);
        onCompleted(state);
      } else {
        await onRefresh();
      }
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
      // If the server closed the attempt (time up / deadline), reload state.
      const status = (err as { status?: number })?.status;
      if (status === 400) {
        try {
          const state = await assignmentApi.getParticipant(token);
          if (state.status === 'COMPLETED') onCompleted(state);
          else await onRefresh();
        } catch {
          /* keep the error message */
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!q || !meta) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center gap-4 px-5 text-white">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="text-sm font-semibold">Loading your next question...</p>
      </div>
    );
  }

  const progressPct = Math.round((participant.currentIndex / Math.max(1, participant.totalQuestions)) * 100);
  const canSubmit = !!buildAnswer();

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-primary-800 via-primary to-secondary pb-12">
      <div className="bg-dots pointer-events-none fixed inset-0 opacity-20" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-primary-800/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 shrink-0 items-center rounded-xl bg-white/15 px-2.5 text-sm font-extrabold text-white">
              {participant.currentIndex + 1}/{participant.totalQuestions}
            </span>
            <span className="hidden truncate text-sm font-bold text-white/90 sm:block">{participant.quizTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            {overallLeftSec !== null && (
              <span className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-extrabold ${overallLeftSec <= 60 ? 'bg-[#E21B3C] text-white' : 'bg-white/15 text-white'}`}>
                <Clock className="h-4 w-4" /> {Math.floor(overallLeftSec / 60)}:{String(overallLeftSec % 60).padStart(2, '0')}
              </span>
            )}
            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-extrabold text-white">
              <Zap className="h-4 w-4 text-[#F5C542]" fill="currentColor" /> {participant.score}
            </span>
          </div>
        </div>
        <div className="mx-auto max-w-3xl px-4 pb-3">
          <div className="h-2 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-[#F5C542] transition-all duration-500" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl px-4 pt-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-white">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">
            <span aria-hidden>{'🙂'}</span> {participant.nickname}
          </span>
          {graded && q.type !== 'SLIDE' && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold ${scoringExpired ? 'bg-red-500/30 text-white' : 'bg-white/15 text-white'}`}>
              <Timer className="h-3.5 w-3.5" /> {scoringExpired ? 'Scoring time is over' : `${Math.ceil(scoringLeftMs / 1000)}s left for full points`}
            </span>
          )}
        </div>

        {/* Keyed motion view without an exit gate so the next question shows instantly, even in a background tab. */}
        <motion.div key={q.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
            {/* Question card */}
            <div className="rounded-4xl bg-white p-5 shadow-pop sm:p-6">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary">{meta.label}</span>
                {graded && q.points > 0 ? (
                  <span className="rounded-full bg-[#FCF5E0] px-3 py-1 text-xs font-extrabold text-[#9a7200]">{q.points === 2000 ? 'Double points · 2000' : '1000 pts max'}</span>
                ) : (
                  <span className="rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-muted">Not scored</span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-muted"><Timer className="h-3 w-3" /> {q.timeLimit}s</span>
              </div>
              <h1 className="text-balance mt-4 whitespace-pre-wrap text-center text-xl font-extrabold leading-snug sm:text-2xl">{q.text}</h1>
              {q.imageUrl && <img src={q.imageUrl} alt="" className="mx-auto mt-4 max-h-60 rounded-2xl object-contain" />}
              {q.type === 'QUIZ' && q.multi && <p className="mt-3 text-center text-sm font-bold text-primary">Select all correct answers, then submit.</p>}
            </div>

            {scoringExpired && graded && (
              <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-center text-sm font-semibold text-[#9a7200]">
                The scoring time for this question ended. You can still submit so you can move on, but it will not earn points.
              </div>
            )}

            {errorMsg && (
              <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-center text-sm font-semibold text-danger">
                {errorMsg}
              </p>
            )}

            {/* Answer area */}
            <div className="mt-4">
              {q.type === 'SLIDE' ? (
                <div className="rounded-4xl bg-white/95 p-6 text-center shadow-pop">
                  <span className="text-3xl">📘</span>
                  <p className="mt-2 text-sm text-muted">Read the slide above, then continue to the next question.</p>
                  <Button size="lg" className="mt-4 h-13 w-full text-base" loading={submitting} onClick={() => submit()}>
                    Continue <ArrowRight className="h-5 w-5" />
                  </Button>
                </div>
              ) : q.type === 'QUIZ' || q.type === 'POLL' || q.type === 'TRUE_FALSE' ? (
                <form onSubmit={submit}>
                  <div className={`grid gap-3 ${q.type === 'TRUE_FALSE' ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    {q.options.map((opt, i) => {
                      const style = ANSWER_STYLES[i % 4]!;
                      const Icon = shapeIcons[i % 4]!;
                      const multi = q.type === 'QUIZ' && !!q.multi;
                      const active = selectedIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            if (multi) setSelectedIds((prev) => (prev.includes(opt.id) ? prev.filter((x) => x !== opt.id) : [...prev, opt.id]));
                            else setSelectedIds([opt.id]);
                          }}
                          aria-pressed={active}
                          className={`flex min-h-[80px] items-center gap-3 rounded-3xl ${style.bg} px-4 py-4 text-left text-white shadow-card transition active:scale-[0.98] ${active ? 'ring-4 ring-white ring-offset-2 ring-offset-primary-700' : 'hover:brightness-105'} ${q.type === 'TRUE_FALSE' ? 'flex-col justify-center gap-1 text-center' : ''}`}
                        >
                          {multi ? (
                            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-white/80 ${active ? 'bg-white text-ink' : ''}`}>
                              {active && <Check className="h-4 w-4" strokeWidth={3} />}
                            </span>
                          ) : active ? (
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-ink"><Check className="h-4 w-4" strokeWidth={3} /></span>
                          ) : (
                            <Icon className="h-5 w-5 shrink-0 opacity-90" fill="currentColor" />
                          )}
                          <span className="text-base font-extrabold leading-tight sm:text-lg">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Button type="submit" size="lg" className="mt-4 h-14 w-full bg-white text-base text-primary hover:bg-primary-50" loading={submitting} disabled={!canSubmit}>
                    <Send className="h-5 w-5" /> Submit answer
                  </Button>
                </form>
              ) : q.type === 'PUZZLE' ? (
                <div className="rounded-4xl bg-white p-5 shadow-pop">
                  <p className="text-center text-sm font-bold text-ink">Tap the items below in the correct order.</p>
                  <div className="mt-4 space-y-2">
                    {orderedIds.length === 0 && <div className="rounded-2xl border-2 border-dashed border-primary-200 px-4 py-5 text-center text-sm text-muted">Your order will appear here.</div>}
                    {orderedIds.map((id, i) => (
                      <motion.button
                        key={id}
                        layout
                        type="button"
                        onClick={() => {
                          setOrderedIds((o) => o.filter((x) => x !== id));
                          setPool((p) => [...p, { id, text: q.options.find((o) => o.id === id)?.text || '' }]);
                        }}
                        className="flex w-full items-center gap-3 rounded-2xl bg-primary-50 px-4 py-3 text-left transition hover:bg-primary-100"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-extrabold text-white">{i + 1}</span>
                        <span className="flex-1 text-sm font-bold text-ink">{q.options.find((o) => o.id === id)?.text}</span>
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
                            onClick={() => {
                              setPool((p) => p.filter((x) => x.id !== item.id));
                              setOrderedIds((o) => [...o, item.id]);
                            }}
                            className="flex w-full items-center gap-3 rounded-2xl border-2 border-primary-100 bg-white px-4 py-3 text-left text-sm font-bold text-ink transition hover:border-primary hover:bg-primary-50"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-canvas text-primary"><ArrowRight className="h-4 w-4" /></span>
                            {item.text}
                          </motion.button>
                        ))}
                      </div>
                    </>
                  )}
                  <Button size="lg" className="mt-4 h-14 w-full text-base" loading={submitting} disabled={orderedIds.length !== q.options.length || q.options.length === 0} onClick={() => submit()}>
                    <Send className="h-5 w-5" /> Submit order
                  </Button>
                </div>
              ) : q.type === 'SHORT_ANSWER' || q.type === 'WORD_CLOUD' ? (
                <form onSubmit={submit} className="rounded-4xl bg-white p-5 shadow-pop">
                  <input
                    value={textAnswer}
                    onChange={(e) => {
                      setTextAnswer(e.target.value);
                      setErrorMsg(null);
                    }}
                    maxLength={q.type === 'WORD_CLOUD' ? 40 : 120}
                    placeholder={q.type === 'WORD_CLOUD' ? 'Type one word...' : 'Type your answer...'}
                    className="h-14 w-full rounded-2xl border-2 border-primary-100 bg-canvas px-4 text-center text-lg font-bold text-ink placeholder:font-medium placeholder:text-muted/60 focus:border-primary focus:bg-white focus:outline-none"
                  />
                  {q.type === 'SHORT_ANSWER' && <p className="mt-2 text-center text-xs text-muted">Capital letters, accents and punctuation are ignored when we check your answer.</p>}
                  <Button type="submit" size="lg" className="mt-3 h-14 w-full text-base" loading={submitting} disabled={!textAnswer.trim()}>
                    <Send className="h-5 w-5" /> Submit answer
                  </Button>
                </form>
              ) : (
                <form onSubmit={submit} className="rounded-4xl bg-white p-5 shadow-pop">
                  <textarea
                    value={textAnswer}
                    onChange={(e) => {
                      setTextAnswer(e.target.value);
                      setErrorMsg(null);
                    }}
                    maxLength={500}
                    rows={4}
                    placeholder="Share your thoughts..."
                    className="w-full resize-none rounded-2xl border-2 border-primary-100 bg-canvas px-4 py-3 text-base font-medium text-ink focus:border-primary focus:bg-white focus:outline-none"
                  />
                  <div className="mt-1 text-right text-[11px] font-semibold text-muted">{textAnswer.length}/500</div>
                  <Button type="submit" size="lg" className="mt-2 h-14 w-full text-base" loading={submitting} disabled={!textAnswer.trim()}>
                    <Send className="h-5 w-5" /> Send response
                  </Button>
                </form>
              )}
            </div>

            {scoringExpired && graded && (
              <button type="button" onClick={() => navigate('/')} className="mx-auto mt-5 block text-xs font-semibold text-white/70 underline underline-offset-2 hover:text-white">
                Leave assignment
              </button>
            )}
        </motion.div>
      </main>
    </div>
  );
}

// ================================================================== COMPLETED
function CompletedView({ participant, onRestart }: { participant: ParticipantState; onRestart: () => void }) {
  const review = participant.review || [];
  const correct = review.filter((r) => r.isCorrect === true).length;
  const incorrect = review.filter((r) => r.isCorrect === false).length;
  const graded = correct + incorrect;
  const accuracy = graded > 0 ? Math.round((correct / graded) * 100) : 0;
  const pct = participant.maxScore > 0 ? Math.round((participant.score / participant.maxScore) * 100) : 0;

  const message = graded === 0 ? 'Assignment complete!' : pct >= 85 ? 'Outstanding work!' : pct >= 65 ? 'Great job!' : pct >= 40 ? 'Good effort!' : 'Nice try - keep practicing!';
  const emoji = pct >= 85 ? '🏆' : pct >= 65 ? '🎉' : pct >= 40 ? '👍' : '💪';

  return (
    <div className="min-h-screen bg-canvas pb-14">
      {/* Hero */}
      <div className="relative overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary pb-20 pt-6 text-white">
        <div className="bg-dots absolute inset-0 opacity-20" />
        <div className="absolute -right-20 top-0 h-72 w-72 rounded-full bg-[#D89E00]/20 blur-3xl" />
        <div className="relative mx-auto max-w-3xl px-4 sm:px-6">
          <div className="flex items-center justify-between">
            <Logo light to="/" />
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">Code {participant.code}</span>
          </div>
          <div className="mt-8 text-center">
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 15 }} className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-white/15 text-5xl ring-8 ring-white/10">
              <span aria-hidden>{emoji}</span>
            </motion.div>
            <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.25em] text-[#F5C542]">Assignment complete</p>
            <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{message}</h1>
            <p className="mt-2 text-sm text-white/80">
              {participant.quizTitle} · {participant.nickname}
            </p>

            <div className="mx-auto mt-7 grid max-w-lg grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white/12 px-3 py-3.5 ring-1 ring-white/15 backdrop-blur-sm">
                <p className="text-2xl font-extrabold text-[#F5C542]">{participant.score}</p>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">Points{participant.maxScore ? ` / ${participant.maxScore}` : ''}</p>
              </div>
              <div className="rounded-2xl bg-white/12 px-3 py-3.5 ring-1 ring-white/15 backdrop-blur-sm">
                <p className="text-2xl font-extrabold">{accuracy}%</p>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">Accuracy</p>
              </div>
              <div className="rounded-2xl bg-white/12 px-3 py-3.5 ring-1 ring-white/15 backdrop-blur-sm">
                <p className="text-2xl font-extrabold">{correct}<span className="text-base text-white/60">/{graded || 0}</span></p>
                <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">Correct</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <main className="relative mx-auto -mt-10 max-w-3xl px-4 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-white px-5 py-4 shadow-soft">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Trophy className="h-5 w-5 text-[#D89E00]" /> Your answers
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> {correct} correct</span>
            <span className="inline-flex items-center gap-1 text-danger"><X className="h-3.5 w-3.5" /> {incorrect} incorrect</span>
            <span className="inline-flex items-center gap-1 text-muted"><Minus className="h-3.5 w-3.5" /> {review.length - graded} not graded</span>
          </div>
        </div>

        {review.length === 0 ? (
          <div className="rounded-3xl bg-white p-8 text-center shadow-soft">
            <p className="text-sm text-muted">This assignment has no questions to review.</p>
          </div>
        ) : (
          <ol className="space-y-3">
            {review.map((r) => {
              const meta = questionTypeMeta(r.type);
              const isSlide = r.type === 'SLIDE';
              const your = answerText(r, r.yourAnswer);
              const unanswered = !r.yourAnswer || (!r.yourAnswer.selectedOptionIds?.length && !r.yourAnswer.order?.length && !r.yourAnswer.text);
              const stateLabel = r.isCorrect === true ? 'Correct' : r.isCorrect === false ? (unanswered ? 'No answer' : 'Incorrect') : unanswered && !isSlide ? 'No answer' : 'Not graded';
              const stateClass = r.isCorrect === true ? 'bg-green-50 text-success' : r.isCorrect === false ? 'bg-red-50 text-danger' : 'bg-canvas text-muted';
              return (
                <li key={r.questionId} className="rounded-3xl border border-primary-100/70 bg-white p-5 shadow-soft">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary text-xs font-extrabold text-white">{r.order}</span>
                    <span className="rounded-full bg-primary-50 px-2.5 py-1 text-[11px] font-bold text-primary">{meta.label}</span>
                    <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${stateClass}`}>
                      {r.isCorrect === true && <Check className="h-3 w-3" strokeWidth={3} />}
                      {r.isCorrect === false && <X className="h-3 w-3" strokeWidth={3} />}
                      {stateLabel}
                    </span>
                    {!isSlide && (
                      <span className="rounded-full bg-[#FCF5E0] px-2.5 py-1 text-[11px] font-extrabold text-[#9a7200]">
                        +{r.points}{r.maxPoints ? ` / ${r.maxPoints}` : ''} pts
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap text-sm font-extrabold leading-relaxed sm:text-base">{r.text}</p>

                  {!isSlide && (
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      <div className={`rounded-2xl px-3.5 py-3 ${r.isCorrect === true ? 'bg-green-50' : r.isCorrect === false ? 'bg-red-50' : 'bg-canvas'}`}>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Your answer</p>
                        <p className="mt-1 text-sm font-bold text-ink">{your}</p>
                        {r.timeTakenMs > 0 && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-muted"><Timer className="h-3 w-3" /> {(r.timeTakenMs / 1000).toFixed(1)}s</p>
                        )}
                      </div>
                      <div className="rounded-2xl bg-success/10 px-3.5 py-3">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-success">Correct answer</p>
                        <p className="mt-1 text-sm font-bold text-ink">
                          {r.type === 'QUIZ' || r.type === 'TRUE_FALSE'
                            ? r.correctText || '-'
                            : r.type === 'PUZZLE'
                              ? r.correctOrder.map((id) => r.optionLabels[id] || '?').join(' → ') || '-'
                              : r.type === 'SHORT_ANSWER'
                                ? r.acceptedAnswers.join(' / ') || '-'
                                : r.type === 'POLL'
                                  ? 'Opinion poll - no correct answer'
                                  : r.type === 'WORD_CLOUD'
                                    ? 'Words were collected from everyone'
                                    : 'Open responses are not graded'}
                        </p>
                      </div>
                    </div>
                  )}

                  {r.explanation && (
                    <div className="mt-3 rounded-2xl bg-primary-50 px-3.5 py-3">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-primary">Why?</p>
                      <p className="mt-1 text-sm leading-relaxed text-ink/80">{r.explanation}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/">
            <Button size="lg" className="h-13 w-full px-7 sm:w-auto">
              Back to Quizora
            </Button>
          </Link>
          <Button size="lg" variant="outline" className="h-13 px-7" onClick={onRestart}>
            Submit another attempt
          </Button>
        </div>
        <p className="mt-4 text-center text-xs text-muted">
          Your result was saved automatically. Times shown are wall-clock time from when each question appeared.
        </p>
      </main>
    </div>
  );
}
