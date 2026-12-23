import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Eye,
  Gamepad2,
  Globe,
  Lock,
  Pencil,
  PlayCircle,
  Sparkles,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import { Avatar, Badge, Button, Card, CoverImage, EmptyState, PageLoader, Spinner } from '../components/ui';
import { quizApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { getErrorMessage, formatDuration, formatNumber, timeAgo } from '../utils/format';
import { questionTypeMeta } from '../utils/constants';

export default function QuizDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showAnswers, setShowAnswers] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['quiz', id], queryFn: () => quizApi.get(id), enabled: !!id });

  const duplicateMutation = useMutation({
    mutationFn: () => quizApi.duplicate(id),
    onSuccess: (res) => {
      toast.success('A copy was added to your library.');
      queryClient.invalidateQueries({ queryKey: ['library'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/quiz/${res.quiz.id}/edit`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (isLoading) return <div className="container-page py-10"><PageLoader label="Loading quiz..." /></div>;

  if (isError || !data) {
    const status = (error as { status?: number } | null)?.status;
    return (
      <div className="container-page py-16">
        <EmptyState
          icon={<Lock />}
          title={status === 403 ? 'This quiz is private' : status === 404 ? 'Quiz not found' : 'Could not load this quiz'}
          description={
            status === 403
              ? 'The owner has not published this quiz. Ask them for a game PIN or an assignment code instead.'
              : status === 404
                ? 'The quiz may have been deleted or the link is incorrect.'
                : 'Check your connection and try again.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => navigate('/discover')}>Explore public quizzes</Button>
              <Button variant="outline" onClick={() => refetch()}>Try again</Button>
            </div>
          }
        />
      </div>
    );
  }

  const { quiz, isOwner } = data;
  const questions = quiz.questions || [];
  const totalTime = questions.reduce((s, q) => s + q.timeLimit, 0);
  const maxPoints = questions.reduce((s, q) => s + (['QUIZ', 'TRUE_FALSE', 'PUZZLE', 'SHORT_ANSWER'].includes(q.type) ? q.points : 0), 0);
  const types = [...new Set(questions.map((q) => questionTypeMeta(q.type).label))];
  const canHost = isOwner;

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary pb-28 pt-8 text-white">
        <div className="bg-dots absolute inset-0 opacity-20" />
        <div className="container-page relative">
          <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-white/90 transition hover:bg-white/20">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">{quiz.category}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                  {quiz.visibility === 'PUBLIC' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {quiz.visibility === 'PUBLIC' ? 'Public' : 'Private'}
                </span>
                {!quiz.published && <span className="rounded-full bg-[#F5C542] px-3 py-1 text-xs font-extrabold text-ink">Draft</span>}
              </div>
              <h1 className="text-balance mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">{quiz.title}</h1>
              {quiz.description && <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85">{quiz.description}</p>}

              <div className="mt-6 flex items-center gap-3">
                <Avatar avatar={quiz.creator?.avatarUrl} name={quiz.creator?.name || 'Quizora'} size="sm" className="bg-white/20 text-white" />
                <div>
                  <p className="text-sm font-bold">{quiz.creator?.name || 'Quizora creator'}</p>
                  <p className="text-xs text-white/65">Updated {timeAgo(quiz.updatedAt)} · {formatNumber(quiz.playCount)} plays</p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                {canHost ? (
                  <>
                    <Button size="lg" className="h-13 bg-white px-7 text-primary hover:bg-primary-50" onClick={() => navigate(`/host/${quiz.id}`)}>
                      <PlayCircle className="h-5 w-5" /> Host live
                    </Button>
                    <Button size="lg" variant="outline" className="h-13 border-2 border-white/40 bg-transparent px-6 text-white hover:border-white hover:bg-white/10" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>
                      <Pencil className="h-5 w-5" /> Edit quiz
                    </Button>
                    <Button size="lg" variant="outline" className="h-13 border-2 border-white/40 bg-transparent px-6 text-white hover:border-white hover:bg-white/10" onClick={() => navigate(`/assign/${quiz.id}`)}>
                      <ClipboardList className="h-5 w-5" /> Assign
                    </Button>
                  </>
                ) : user ? (
                  <>
                    <Button size="lg" className="h-13 bg-[#F5C542] px-7 text-ink hover:bg-[#e6b32e]" loading={duplicateMutation.isPending} onClick={() => duplicateMutation.mutate()}>
                      <Copy className="h-5 w-5" /> Copy & host this quiz
                    </Button>
                    <Button size="lg" variant="outline" className="h-13 border-2 border-white/40 bg-transparent px-6 text-white hover:border-white hover:bg-white/10" onClick={() => navigate('/join')}>
                      <Gamepad2 className="h-5 w-5" /> Join a game
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="lg" className="h-13 bg-white px-7 text-primary hover:bg-primary-50" onClick={() => navigate('/login', { state: { from: { pathname: `/quiz/${quiz.id}` } } })}>
                      Log in to host or copy
                    </Button>
                    <Button size="lg" variant="outline" className="h-13 border-2 border-white/40 bg-transparent px-6 text-white hover:border-white hover:bg-white/10" onClick={() => navigate('/join')}>
                      <Gamepad2 className="h-5 w-5" /> Join a game
                    </Button>
                  </>
                )}
              </div>
              {!isOwner && user && (
                <p className="mt-3 text-xs text-white/65">Copying adds your own editable version to your library. The original creator keeps their quiz.</p>
              )}
            </div>

            <div className="relative">
              <CoverImage src={quiz.coverImage} title={quiz.title} theme={quiz.theme} rounded="rounded-4xl" className="aspect-[16/10] w-full shadow-pop ring-4 ring-white/15" />
              <div className="absolute -bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-2xl bg-white px-5 py-3 text-ink shadow-card">
                <div className="text-center">
                  <p className="text-lg font-extrabold leading-none">{questions.length}</p>
                  <p className="text-[11px] font-bold text-muted">Questions</p>
                </div>
                <div className="h-8 w-px bg-primary-100" />
                <div className="text-center">
                  <p className="text-lg font-extrabold leading-none">{formatDuration(totalTime)}</p>
                  <p className="text-[11px] font-bold text-muted">Total time</p>
                </div>
                <div className="h-8 w-px bg-primary-100" />
                <div className="text-center">
                  <p className="text-lg font-extrabold leading-none">{formatNumber(maxPoints)}</p>
                  <p className="text-[11px] font-bold text-muted">Max points</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Body */}
      <section className="container-page -mt-10 pb-16">
        <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
          <Card className="p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold">Quiz preview</h2>
                <p className="text-sm text-muted">{questions.length} {questions.length === 1 ? 'question' : 'questions'} in this quiz</p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setShowAnswers((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${showAnswers ? 'bg-primary text-white' : 'bg-primary-50 text-primary hover:bg-primary-100'}`}
                >
                  <Eye className="h-3.5 w-3.5" /> {showAnswers ? 'Hiding answers' : 'Show answers'}
                </button>
              )}
            </div>

            {questions.length === 0 ? (
              <div className="mt-6 rounded-2xl border-2 border-dashed border-primary-100 px-4 py-10 text-center text-sm text-muted">
                This quiz has no questions yet.
                {isOwner && (
                  <div className="mt-4">
                    <Button size="sm" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>
                      <Pencil className="h-3.5 w-3.5" /> Add questions
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <ol className="mt-5 space-y-3">
                {questions.map((q, i) => {
                  const meta = questionTypeMeta(q.type);
                  return (
                    <li key={q.id} className="rounded-2xl border border-primary-100/80 bg-canvas/50 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary text-xs font-extrabold text-white">{i + 1}</span>
                        <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-primary shadow-soft">{meta.label}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted"><Timer className="h-3 w-3" /> {q.timeLimit}s</span>
                        <span className="text-[11px] font-semibold text-muted">· {q.points === 2000 ? 'Double points (2000)' : q.points === 0 ? 'No points' : 'Standard (1000)'}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm font-bold leading-relaxed sm:text-base">{q.text}</p>
                      {q.imageUrl && <img src={q.imageUrl} alt="" className="mt-3 max-h-44 rounded-xl object-contain" />}
                      {['QUIZ', 'TRUE_FALSE', 'POLL'].includes(q.type) && q.options.length > 0 && (
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {q.options.map((o) => (
                            <div
                              key={o.id}
                              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
                                showAnswers && o.isCorrect && (q.type === 'QUIZ' || q.type === 'TRUE_FALSE') ? 'bg-success/10 text-success ring-1 ring-success/30' : 'bg-white text-ink/80'
                              }`}
                            >
                              {showAnswers && o.isCorrect && (q.type === 'QUIZ' || q.type === 'TRUE_FALSE') && <Check className="h-4 w-4 shrink-0" strokeWidth={3} />}
                              <span>{o.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {q.type === 'PUZZLE' && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {q.options.map((o, oi) => (
                            <span key={o.id} className="inline-flex items-center gap-1.5">
                              <span className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${showAnswers ? 'bg-success/10 text-success' : 'bg-white text-ink/80'}`}>
                                {showAnswers ? `${oi + 1}. ` : ''}{o.text}
                              </span>
                              {oi < q.options.length - 1 && <span className="text-muted">·</span>}
                            </span>
                          ))}
                        </div>
                      )}
                      {q.type === 'SHORT_ANSWER' && showAnswers && (
                        <p className="mt-2 text-xs font-bold text-success">Accepted: {(q.acceptedAnswers || []).join(' / ') || '-'}</p>
                      )}
                      {showAnswers && q.explanation && <p className="mt-2 rounded-xl bg-primary-50 px-3 py-2 text-xs leading-relaxed text-ink/80"><strong className="text-primary">Why:</strong> {q.explanation}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          <aside className="space-y-5">
            <Card className="p-5 sm:p-6">
              <h3 className="text-base font-extrabold">Quiz details</h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Category</dt><dd className="font-bold">{quiz.category}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Visibility</dt><dd className="font-bold">{quiz.visibility === 'PUBLIC' ? 'Public' : 'Private'}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Status</dt><dd><Badge variant={quiz.published ? 'success' : 'warning'}>{quiz.published ? 'Published' : 'Draft'}</Badge></dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Language</dt><dd className="font-bold uppercase">{quiz.language}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Plays</dt><dd className="font-bold">{formatNumber(quiz.playCount)}</dd></div>
                <div className="flex items-center justify-between gap-3"><dt className="text-muted">Last updated</dt><dd className="font-bold">{timeAgo(quiz.updatedAt)}</dd></div>
              </dl>
              <div className="mt-4 border-t border-primary-100/70 pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">Question types</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {types.map((t) => (
                    <span key={t} className="rounded-full bg-primary-50 px-2.5 py-1 text-[11px] font-bold text-primary">{t}</span>
                  ))}
                </div>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="bg-gradient-to-br from-primary-700 to-secondary p-5 text-white">
                <div className="flex items-center gap-2"><Users className="h-5 w-5" /><h3 className="text-base font-extrabold">Play it live</h3></div>
                <p className="mt-2 text-sm leading-relaxed text-white/85">
                  Players join with a 6-digit PIN on their own phone. No account is needed for players.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  {canHost ? (
                    <Button className="bg-white text-primary hover:bg-primary-50" onClick={() => navigate(`/host/${quiz.id}`)}>
                      <PlayCircle className="h-4 w-4" /> Host live now
                    </Button>
                  ) : (
                    <Button className="bg-white text-primary hover:bg-primary-50" onClick={() => navigate('/join')}>
                      <Gamepad2 className="h-4 w-4" /> Join a game with a PIN
                    </Button>
                  )}
                  <Link to="/discover" className="text-center text-xs font-semibold text-white/75 underline underline-offset-2 hover:text-white">
                    Explore more public quizzes
                  </Link>
                </div>
              </div>
            </Card>

            {isOwner && (
              <Card className="p-5">
                <div className="flex items-center gap-2 text-sm font-extrabold"><Sparkles className="h-4 w-4 text-primary" /> Creator tips</div>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
                  <li className="flex gap-2"><Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> Keep questions at 20 seconds for live games and 30-60 for tough ones.</li>
                  <li className="flex gap-2"><Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> Use double points on the final question for a dramatic finish.</li>
                  <li className="flex gap-2"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> Publish the quiz to share it in Discover.</li>
                </ul>
              </Card>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
