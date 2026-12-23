import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { ArrowLeft, CalendarClock, CheckCircle2, ClipboardList, Clock, Copy, ExternalLink, Link2, Sparkles, Timer, Users } from 'lucide-react';
import { Button, Card, CoverImage, EmptyState, Field, Input, PageLoader, Select } from '../components/ui';
import { assignmentApi, quizApi } from '../services/api';
import type { Assignment } from '../types';
import { getErrorMessage } from '../utils/format';

const TIME_LIMITS = [
  { value: 0, label: 'No overall time limit' },
  { value: 300, label: '5 minutes' },
  { value: 600, label: '10 minutes' },
  { value: 900, label: '15 minutes' },
  { value: 1200, label: '20 minutes' },
  { value: 1800, label: '30 minutes' },
  { value: 2700, label: '45 minutes' },
  { value: 3600, label: '60 minutes' },
  { value: 5400, label: '90 minutes' },
  { value: 7200, label: '120 minutes' },
];

function localInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AssignQuiz() {
  const { quizId = '' } = useParams();
  const navigate = useNavigate();
  const [deadline, setDeadline] = useState('');
  const [timeLimit, setTimeLimit] = useState(0);
  const [created, setCreated] = useState<Assignment | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data, isLoading, isError, error } = useQuery({ queryKey: ['quiz', quizId], queryFn: () => quizApi.get(quizId), enabled: !!quizId });

  const minDeadline = useMemo(() => localInputValue(new Date(Date.now() + 5 * 60 * 1000)), []);

  const createMutation = useMutation({
    mutationFn: () => {
      let iso: string | null = null;
      if (deadline) {
        const d = new Date(deadline);
        if (Number.isNaN(d.getTime())) throw new Error('Enter a valid deadline date and time.');
        if (d.getTime() <= Date.now()) throw new Error('The deadline must be in the future.');
        iso = d.toISOString();
      }
      return assignmentApi.create({ quizId, deadline: iso, timeLimitSec: timeLimit > 0 ? timeLimit : null });
    },
    onSuccess: (res) => {
      setCreated(res.assignment);
      toast.success('Assignment created!');
    },
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  const shareUrl = created ? `${window.location.origin}/assignment/${created.code}` : '';

  useEffect(() => {
    if (!shareUrl) return;
    let cancelled = false;
    QRCode.toDataURL(shareUrl, { width: 420, margin: 1, color: { dark: '#32106B', light: '#FFFFFF' } })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Assignment link copied!');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy the link. Select and copy it manually.');
    }
  };

  if (isLoading) return <PageLoader label="Loading quiz..." />;

  if (isError || !data) {
    const status = (error as { status?: number } | null)?.status;
    return (
      <EmptyState
        title={status === 403 ? 'You can only assign your own quizzes' : 'Quiz not found'}
        description="Go back to your library and pick one of your quizzes to assign."
        action={<Button onClick={() => navigate('/library')}>Back to my library</Button>}
      />
    );
  }

  const { quiz, isOwner } = data;
  if (!isOwner) {
    return (
      <EmptyState
        title="You can only assign your own quizzes"
        description="Copy this quiz to your library first, then create an assignment from your copy."
        action={<Button onClick={() => navigate(`/quiz/${quiz.id}`)}>Open quiz</Button>}
      />
    );
  }
  if (!quiz.questions?.length) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="Add questions first"
        description="This quiz has no questions, so players would have nothing to answer. Add at least one question, then create an assignment."
        action={<Button onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>Edit quiz</Button>}
      />
    );
  }

  // ------------------------------------------------ success screen
  if (created) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Link to="/assignments" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" /> All assignments
        </Link>

        <Card className="overflow-hidden">
          <div className="relative bg-gradient-to-br from-primary-700 via-primary to-secondary p-6 text-center text-white sm:p-8">
            <div className="bg-dots absolute inset-0 opacity-25" />
            <div className="relative">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-white/15">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">Assignment is ready!</h1>
              <p className="mt-2 text-sm text-white/85">Share this code or link. Players open it, enter a nickname, and complete the quiz at their own pace.</p>
            </div>
          </div>

          <div className="grid gap-6 p-6 sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Quiz</p>
              <p className="text-lg font-extrabold">{created.quiz.title}</p>

              <div className="mt-5 rounded-3xl bg-gradient-to-br from-primary-50 via-white to-primary-50 p-5 text-center ring-1 ring-primary-100">
                <p className="text-xs font-extrabold uppercase tracking-widest text-muted">Assignment code</p>
                <p className="mt-1 select-all text-4xl font-extrabold tracking-[0.2em] text-primary sm:text-5xl">{created.code}</p>
              </div>

              <div className="mt-4 flex items-start gap-2 rounded-2xl bg-canvas px-4 py-3">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <p className="break-all text-sm font-semibold text-ink">{shareUrl}</p>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={copyLink}>
                  {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Link copied' : 'Copy link'}
                </Button>
                <a href={shareUrl} target="_blank" rel="noreferrer noopener">
                  <Button variant="outline">
                    <ExternalLink className="h-4 w-4" /> Open assignment page
                  </Button>
                </a>
              </div>

              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-muted">
                <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-primary" /> {created.quiz._count?.questions ?? quiz.questions.length} questions</span>
                <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-primary" /> {created.deadline ? `Due ${new Date(created.deadline).toLocaleString()}` : 'No deadline'}</span>
                <span className="inline-flex items-center gap-1.5"><Timer className="h-3.5 w-3.5 text-primary" /> {created.timeLimitSec ? `${Math.round(created.timeLimitSec / 60)} minute limit` : 'No overall time limit'}</span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 rounded-3xl border border-primary-100 bg-white p-3">
              {qr ? <img src={qr} alt="QR code for the assignment link" className="h-44 w-44 rounded-xl" /> : <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-canvas text-muted">QR</div>}
              <p className="text-[11px] font-bold text-muted">Scan to open</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary-100/70 bg-canvas/60 px-6 py-4">
            <Button variant="outline" onClick={() => { setCreated(null); setDeadline(''); setTimeLimit(0); setQr(null); setFormError(null); }}>
              Create another
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate('/library')}>My library</Button>
              <Button onClick={() => navigate('/assignments')}>View all assignments</Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // ------------------------------------------------ create form
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to={`/quiz/${quiz.id}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to quiz
      </Link>

      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">Assign this quiz</h1>
        <p className="mt-1 text-sm text-muted">Create a self-paced assignment. Players complete it on their own schedule, without a live game room.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-extrabold">Assignment settings</h2>
          <form
            className="mt-5 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              setFormError(null);
              createMutation.mutate();
            }}
            noValidate
          >
            <Field label="Deadline (optional)" htmlFor="deadline" hint="Players cannot join or submit after this time. Leave empty for no deadline.">
              <Input id="deadline" type="datetime-local" value={deadline} min={minDeadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
            {deadline && (
              <button type="button" onClick={() => setDeadline('')} className="text-xs font-bold text-primary hover:underline">
                Remove deadline
              </button>
            )}

            <Field label="Overall time limit (optional)" htmlFor="time-limit" hint="The whole attempt must finish within this time. Each question also has its own timer for scoring.">
              <div className="relative">
                <TimelineIcon />
                <Select id="time-limit" value={timeLimit} onChange={(e) => setTimeLimit(Number(e.target.value))} className="pl-10">
                  {TIME_LIMITS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </Select>
              </div>
            </Field>

            {formError && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-danger">{formError}</p>}

            <div className="rounded-2xl bg-primary-50/60 px-4 py-3 text-xs leading-relaxed text-ink/75">
              <Sparkles className="mb-1 h-4 w-4 text-primary" />
              Answers are graded on the server. Faster correct answers earn more points, up to the question's maximum. Polls, word clouds, open responses and slides are not scored.
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" loading={createMutation.isPending}>
                <ClipboardList className="h-5 w-5" /> Create assignment
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={() => navigate('/library')}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>

        <aside className="space-y-5">
          <Card className="overflow-hidden">
            <CoverImage src={quiz.coverImage} title={quiz.title} theme={quiz.theme} rounded="rounded-none" className="aspect-[16/9] w-full" />
            <div className="p-5">
              <span className="rounded-full bg-primary-50 px-2.5 py-1 text-[11px] font-bold text-primary">{quiz.category}</span>
              <h2 className="mt-2 text-lg font-extrabold">{quiz.title}</h2>
              {quiz.description && <p className="mt-1 text-sm leading-relaxed text-muted">{quiz.description}</p>}
              <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                <div className="rounded-2xl bg-canvas px-3 py-3">
                  <p className="text-xl font-extrabold text-primary">{quiz.questions?.length ?? 0}</p>
                  <p className="text-[11px] font-bold text-muted">Questions</p>
                </div>
                <div className="rounded-2xl bg-canvas px-3 py-3">
                  <p className="text-xl font-extrabold text-primary">{quiz.visibility === 'PUBLIC' ? 'Public' : 'Private'}</p>
                  <p className="text-[11px] font-bold text-muted">Visibility</p>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold"><Clock className="h-4 w-4 text-primary" /> How self-paced mode works</h3>
            <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted">
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[10px] font-extrabold text-primary">1</span> A player opens your link or enters the code.</li>
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[10px] font-extrabold text-primary">2</span> They pick a nickname. No account is needed.</li>
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[10px] font-extrabold text-primary">3</span> Questions appear one at a time and each answer is graded instantly.</li>
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-[10px] font-extrabold text-primary">4</span> At the end they see their score and a full review. You see progress here.</li>
            </ol>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function TimelineIcon() {
  return <Timer className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-primary" />;
}
