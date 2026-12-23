import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileBarChart2,
  HelpCircle,
  Printer,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { Avatar, Badge, Button, Card, CoverImage, EmptyState, PageLoader, Select, Spinner } from '../components/ui';
import { reportApi } from '../services/api';
import type { ReportListRow, ReportPayload } from '../types';
import { questionTypeMeta } from '../utils/constants';
import { formatDate, formatDateTime, formatNumber, percent, timeAgo } from '../utils/format';

const CHART_COLORS = ['#6C2BD9', '#8854E9', '#1368CE', '#26890C', '#D89E00', '#E21B3C', '#9CA3AF'];
const tooltipStyle = { borderRadius: 16, border: '1px solid #E7DDFC', fontSize: 12, boxShadow: '0 12px 30px -12px rgba(50,16,107,.25)' } as const;

function avg(nums: number[]): number {
  if (!nums.length) return 0;
  return Math.round((nums.reduce((s, n) => s + n, 0) / nums.length) * 10) / 10;
}

export default function Reports() {
  const { sessionId } = useParams();
  if (sessionId) return <ReportDetail sessionId={sessionId} />;
  return <ReportsOverview />;
}

// ================================================================== overview
function ReportsOverview() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const quizFilter = searchParams.get('quizId') || '';
  const sessionFilter = searchParams.get('sessionId') || '';
  const [exporting, setExporting] = useState(false);

  const setFilter = (key: 'quizId' | 'sessionId', value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'quizId') next.delete('sessionId');
    setSearchParams(next, { replace: true });
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['reports', { quizId: quizFilter, sessionId: sessionFilter }],
    queryFn: () => reportApi.list({ quizId: quizFilter || undefined, sessionId: sessionFilter || undefined }),
  });

  const reports = data?.reports || [];
  const quizzes = data?.quizzes || [];

  // Load payloads for the most recent reports (up to 10) for charts and analysis.
  const detailQueries = useQueries({
    queries: reports.slice(0, 10).map((r) => ({
      queryKey: ['report', r.sessionId],
      queryFn: () => reportApi.get(r.sessionId),
      staleTime: 60_000,
    })),
  });
  const details = detailQueries.map((q) => q.data).filter(Boolean) as { report: ReportListRow; payload: ReportPayload }[];
  const detailsLoading = detailQueries.some((q) => q.isLoading);

  const stats = useMemo(() => {
    const totalSessions = reports.length;
    const totalParticipants = reports.reduce((s, r) => s + r.totalPlayers, 0);
    const averageScore = avg(reports.map((r) => r.averageScore));
    const averageAccuracy = avg(reports.map((r) => r.averageAccuracy));
    return { totalSessions, totalParticipants, averageScore, averageAccuracy };
  }, [reports]);

  const charts = useMemo(() => {
    // Participation over time (oldest -> newest).
    const participation = [...reports]
      .sort((a, b) => new Date(a.session.finishedAt || a.createdAt).getTime() - new Date(b.session.finishedAt || b.createdAt).getTime())
      .map((r) => ({
        name: new Date(r.session.finishedAt || r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        players: r.totalPlayers,
        score: r.averageScore,
        accuracy: r.averageAccuracy,
      }));

    const allPlayers = details.flatMap((d) => d.payload.players || []);
    let correct = 0;
    let incorrect = 0;
    allPlayers.forEach((p) => {
      correct += p.correct;
      incorrect += p.incorrect;
    });
    // Questions answered by players who did not answer are counted separately.
    const unanswered = allPlayers.reduce((s, p) => s + p.unanswered, 0);
    const answerMix = [
      { name: 'Correct', value: correct, color: '#26890C' },
      { name: 'Incorrect', value: incorrect, color: '#E21B3C' },
      { name: 'Unanswered', value: unanswered, color: '#D1D5DB' },
    ].filter((x) => x.value > 0);

    // Score histogram across loaded reports.
    const maxScore = Math.max(1, ...allPlayers.map((p) => p.score));
    const bucketCount = 5;
    const bucketSize = Math.max(1, Math.ceil(maxScore / bucketCount / 100) * 100);
    const buckets = Array.from({ length: bucketCount }, (_, i) => ({
      name: `${formatNumber(i * bucketSize)}-${formatNumber((i + 1) * bucketSize - 1)}`,
      players: 0,
    }));
    allPlayers.forEach((p) => {
      const idx = Math.min(bucketCount - 1, Math.floor(p.score / bucketSize));
      buckets[idx]!.players += 1;
    });

    // Top performers across loaded reports.
    const topPlayers = [...allPlayers]
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((p) => ({ name: p.nickname.length > 12 ? `${p.nickname.slice(0, 11)}…` : p.nickname, score: p.score, accuracy: p.accuracy }));

    return { participation, answerMix, buckets, topPlayers, correct, incorrect, unanswered, totalAnswers: correct + incorrect + unanswered };
  }, [reports, details]);

  const analysisData = useMemo(() => {
    if (sessionFilter) {
      return details.find((d) => d.report.sessionId === sessionFilter) || details[0] || null;
    }
    return details[0] || null;
  }, [details, sessionFilter]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await reportApi.exportCsv({ quizId: quizFilter || undefined, sessionId: sessionFilter || undefined });
    } catch {
      /* toast handled by browser download failure - show alert below */
    } finally {
      setExporting(false);
    }
  };

  const sessionOptions = reports.filter((r) => !quizFilter || r.quizId === quizFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Reports & Analytics</h1>
          <p className="mt-1 text-sm text-muted">Real results from every live game you hosted. Filter by quiz or session, then export to CSV.</p>
        </div>
        <Button variant="outline" loading={exporting} disabled={reports.length === 0} onClick={handleExport}>
          <Download className="h-4 w-4" /> Export CSV
        </Button>
      </div>

      {/* Filters */}
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:flex-wrap">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <FileBarChart2 className="h-4 w-4 text-primary" /> Filters
        </div>
        <Select value={quizFilter} onChange={(e) => setFilter('quizId', e.target.value)} className="sm:w-60" aria-label="Filter reports by quiz">
          <option value="">All quizzes</option>
          {quizzes.map((q) => (
            <option key={q.id} value={q.id}>{q.title}</option>
          ))}
        </Select>
        <Select value={sessionFilter} onChange={(e) => setFilter('sessionId', e.target.value)} className="sm:w-64" aria-label="Filter reports by session">
          <option value="">All sessions</option>
          {sessionOptions.map((r) => (
            <option key={r.sessionId} value={r.sessionId}>
              {r.quiz.title} · PIN {r.session.pin} · {formatDate(r.session.finishedAt || r.createdAt)}
            </option>
          ))}
        </Select>
        {(quizFilter || sessionFilter) && (
          <button type="button" onClick={() => setSearchParams(new URLSearchParams(), { replace: true })} className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
            <X className="h-3.5 w-3.5" /> Clear filters
          </button>
        )}
        <span className="text-xs font-semibold text-muted sm:ml-auto">{reports.length} {reports.length === 1 ? 'session' : 'sessions'}</span>
      </Card>

      {isLoading ? (
        <PageLoader label="Loading reports..." />
      ) : isError ? (
        <EmptyState title="Could not load reports" description="Check your connection and try again." action={<Button onClick={() => refetch()}>Try again</Button>} />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<BarChart3 />}
          title={quizFilter || sessionFilter ? 'No reports match these filters' : 'No reports yet'}
          description={
            quizFilter || sessionFilter
              ? 'Try clearing the filters or host another game for this quiz.'
              : 'Host a live game and finish it. Quizora saves the results, leaderboard and question analysis here automatically.'
          }
          action={
            quizFilter || sessionFilter ? (
              <Button variant="secondary" onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}>Clear filters</Button>
            ) : (
              <Button onClick={() => navigate('/library')}>Go to my library</Button>
            )
          }
        />
      ) : (
        <>
          {/* Summary cards */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Total sessions', value: formatNumber(stats.totalSessions), icon: FileBarChart2, color: 'bg-primary-50 text-primary', hint: 'Finished games with reports' },
              { label: 'Total participants', value: formatNumber(stats.totalParticipants), icon: Users, color: 'bg-[#E8F2FD] text-info', hint: `Across ${stats.totalSessions} ${stats.totalSessions === 1 ? 'session' : 'sessions'}` },
              { label: 'Average score', value: formatNumber(stats.averageScore), icon: Trophy, color: 'bg-[#FCF5E0] text-[#9a7200]', hint: 'Mean of session averages' },
              { label: 'Average accuracy', value: `${stats.averageAccuracy}%`, icon: Target, color: 'bg-[#EAF6E6] text-success', hint: 'Correct answers on graded questions' },
            ].map(({ label, value, icon: Icon, color, hint }, i) => (
              <motion.div key={label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className="flex h-full items-center gap-4 p-5">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${color}`}><Icon className="h-6 w-6" /></span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">{label}</p>
                    <p className="mt-0.5 text-2xl font-extrabold">{value}</p>
                    <p className="truncate text-xs text-muted">{hint}</p>
                  </div>
                </Card>
              </motion.div>
            ))}
          </section>

          {detailsLoading && (
            <p className="flex items-center gap-2 text-xs font-semibold text-muted"><Spinner className="h-4 w-4" /> Loading detailed data for charts (latest {Math.min(reports.length, 10)} sessions)...</p>
          )}

          {/* Charts row 1 */}
          <section className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold">Participation over time</h2>
                  <p className="text-xs text-muted">Players per session, oldest to newest</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-50 text-primary"><TrendingUp className="h-4 w-4" /></span>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.participation} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="participationFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6C2BD9" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#6C2BD9" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="players" name="Players" stroke="#6C2BD9" strokeWidth={2.5} fill="url(#participationFill)" dot={{ r: 3, fill: '#6C2BD9' }} activeDot={{ r: 5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold">Average score by session</h2>
                  <p className="text-xs text-muted">Compare how players scored in each game</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FCF5E0] text-[#9a7200]"><Zap className="h-4 w-4" /></span>
              </div>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.participation} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="score" name="Avg score" fill="#8854E9" radius={[8, 8, 0, 0]} maxBarSize={44} />
                    <Bar dataKey="accuracy" name="Avg accuracy %" fill="#1368CE" radius={[8, 8, 0, 0]} maxBarSize={44} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>

          {/* Charts row 2 */}
          <section className="grid gap-5 lg:grid-cols-3">
            <Card className="p-5">
              <h2 className="text-base font-extrabold">Correct vs incorrect</h2>
              <p className="text-xs text-muted">All answers in the latest {Math.min(reports.length, 10)} sessions</p>
              <div className="mt-2 h-56 w-full">
                {charts.answerMix.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted">No answers yet</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={charts.answerMix} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={82} paddingAngle={3} strokeWidth={0}>
                        {charts.answerMix.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              {charts.totalAnswers > 0 && (
                <p className="text-center text-xs font-semibold text-muted">
                  {percent(charts.correct, charts.totalAnswers)}% of {formatNumber(charts.totalAnswers)} answers were correct
                </p>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-extrabold">Score distribution</h2>
              <p className="text-xs text-muted">How many players ended in each score range</p>
              <div className="mt-2 h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.buckets} margin={{ top: 8, right: 6, left: -22, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="players" name="Players" fill="#6C2BD9" radius={[8, 8, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-extrabold">Top participant performance</h2>
              <p className="text-xs text-muted">Highest scores across loaded sessions</p>
              <div className="mt-2 h-56 w-full">
                {charts.topPlayers.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted">No player data yet</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={charts.topPlayers} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10, fill: '#77748A' }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 11, fill: '#242038', fontWeight: 600 }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="score" name="Score" radius={[0, 8, 8, 0]} maxBarSize={18}>
                        {charts.topPlayers.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </section>

          {/* Session analysis */}
          {analysisData ? (
            <section className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-extrabold">Question & player analysis</h2>
                  <p className="text-sm text-muted">
                    {analysisData.payload.quiz.title} · PIN {analysisData.payload.session.pin} · {formatDateTime(analysisData.payload.session.finishedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={analysisData.report.sessionId}
                    onChange={(e) => setFilter('sessionId', e.target.value)}
                    className="w-64"
                    aria-label="Choose session to analyze"
                  >
                    {details.map((d) => (
                      <option key={d.report.sessionId} value={d.report.sessionId}>
                        PIN {d.report.session.pin} · {d.payload.quiz.title}
                      </option>
                    ))}
                  </Select>
                  <Button variant="secondary" onClick={() => navigate(`/reports/${analysisData.report.sessionId}`)}>
                    Open full report <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              {!sessionFilter && reports.length > 10 && (
                <p className="rounded-2xl bg-primary-50/60 px-4 py-2.5 text-xs font-medium text-primary">Showing the latest session. Use the filter above to analyze an older session.</p>
              )}
              <QuestionAnalysis questions={analysisData.payload.questions} />
              <PlayerTable players={analysisData.payload.players} />
            </section>
          ) : null}

          {/* Session list */}
          <section>
            <h2 className="mb-3 text-xl font-extrabold">Saved session reports</h2>
            <Card className="overflow-hidden">
              <div className="hidden grid-cols-[1.6fr_repeat(4,minmax(0,0.7fr))_auto] gap-3 border-b border-primary-100/70 bg-canvas/60 px-5 py-3 text-[11px] font-extrabold uppercase tracking-wider text-muted lg:grid">
                <span>Quiz & session</span>
                <span>Players</span>
                <span>Avg score</span>
                <span>Accuracy</span>
                <span>Finished</span>
                <span className="text-right">Actions</span>
              </div>
              <div className="divide-y divide-primary-100/60">
                {reports.map((r) => (
                  <div key={r.id} className="flex flex-col gap-3 px-4 py-4 transition hover:bg-canvas/50 sm:px-5 lg:grid lg:grid-cols-[1.6fr_repeat(4,minmax(0,0.7fr))_auto] lg:items-center lg:gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <CoverImage src={r.quiz.coverImage} title={r.quiz.title} theme={r.quiz.theme} className="h-11 w-16 shrink-0" rounded="rounded-xl" />
                      <div className="min-w-0">
                        <Link to={`/reports/${r.sessionId}`} className="block truncate text-sm font-extrabold hover:text-primary">{r.quiz.title}</Link>
                        <p className="text-xs text-muted">PIN {r.session.pin} · {formatDate(r.session.finishedAt || r.createdAt)}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold lg:contents">
                      <span className="lg:hidden text-muted">Players:</span>
                      <span className="font-extrabold lg:font-semibold">{r.totalPlayers}</span>
                      <span className="lg:hidden text-muted">Avg score:</span>
                      <span className="lg:font-semibold">{formatNumber(r.averageScore)}</span>
                      <span className="lg:hidden text-muted">Accuracy:</span>
                      <span className="lg:font-semibold">{r.averageAccuracy}%</span>
                      <span className="lg:hidden text-muted">Finished:</span>
                      <span className="text-muted lg:text-ink">{timeAgo(r.session.finishedAt || r.createdAt)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                      <Button size="sm" variant="secondary" onClick={() => navigate(`/reports/${r.sessionId}`)}>
                        View report
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}

// ================================================================== detail
function ReportDetail({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ['report', sessionId], queryFn: () => reportApi.get(sessionId) });

  if (isLoading) return <PageLoader label="Loading report..." />;
  if (isError || !data) {
    const status = (error as { status?: number } | null)?.status;
    return (
      <div className="space-y-4">
        <Link to="/reports" className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> All reports</Link>
        <EmptyState
          icon={<HelpCircle />}
          title={status === 404 ? 'Report not found' : status === 403 ? 'You cannot view this report' : 'Could not load this report'}
          description={status === 404 ? 'This game session does not have a saved report. Reports are created when a hosted game finishes.' : 'Only the host of the session can view its report.'}
          action={<Button onClick={() => (status === 403 || status === 404 ? navigate('/reports') : refetch())}>{status === 403 || status === 404 ? 'Back to reports' : 'Try again'}</Button>}
        />
      </div>
    );
  }

  const { report, payload } = data;
  const summary = payload.summary;
  const questions = payload.questions || [];
  const players = payload.players || [];
  const leaderboard = payload.leaderboard || [];
  const podium = leaderboard.slice(0, 3);
  const finishedAt = payload.session.finishedAt || report.session.finishedAt || report.createdAt;

  // Charts derived from this report.
  const maxScore = Math.max(1, ...players.map((p) => p.score));
  const bucketSize = Math.max(1, Math.ceil(maxScore / 5 / 100) * 100);
  const scoreBuckets = Array.from({ length: 5 }, (_, i) => ({ name: `${formatNumber(i * bucketSize)}-${formatNumber((i + 1) * bucketSize - 1)}`, players: 0 }));
  players.forEach((p) => {
    const idx = Math.min(4, Math.floor(p.score / bucketSize));
    scoreBuckets[idx]!.players += 1;
  });
  const totalCorrect = players.reduce((s, p) => s + p.correct, 0);
  const totalIncorrect = players.reduce((s, p) => s + p.incorrect, 0);
  const totalUnanswered = players.reduce((s, p) => s + p.unanswered, 0);
  const answerMix = [
    { name: 'Correct', value: totalCorrect, color: '#26890C' },
    { name: 'Incorrect', value: totalIncorrect, color: '#E21B3C' },
    { name: 'Unanswered', value: totalUnanswered, color: '#D1D5DB' },
  ].filter((x) => x.value > 0);
  const questionAccuracy = questions.map((q) => ({
    name: `Q${q.order}`,
    accuracy: q.type === 'POLL' || q.type === 'WORD_CLOUD' || q.type === 'OPEN_ENDED' || q.type === 'SLIDE' ? null : q.accuracy,
    time: q.avgResponseTimeMs,
  }));
  const topPlayers = [...players].sort((a, b) => b.score - a.score).slice(0, 8).map((p) => ({ name: p.nickname.length > 12 ? `${p.nickname.slice(0, 11)}…` : p.nickname, score: p.score, accuracy: p.accuracy }));

  const handleExport = async () => {
    setExporting(true);
    try {
      await reportApi.exportCsv({ sessionId });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <button type="button" onClick={() => navigate('/reports')} className="no-print mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> All reports
          </button>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Session report</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="font-bold text-ink">{payload.quiz.title}</span> · Game PIN {payload.session.pin} · {formatDateTime(finishedAt)} · {summary.totalPlayers} {summary.totalPlayers === 1 ? 'player' : 'players'}
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print
          </Button>
          <Button variant="outline" loading={exporting} onClick={handleExport}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Link to={`/quiz/${payload.quiz.id}`}>
            <Button variant="secondary">View quiz</Button>
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Players', value: formatNumber(summary.totalPlayers), icon: Users, color: 'bg-[#E8F2FD] text-info', hint: `${leaderboard.length} ranked` },
          { label: 'Average score', value: formatNumber(summary.averageScore), icon: Zap, color: 'bg-[#FCF5E0] text-[#9a7200]', hint: 'Mean final score' },
          { label: 'Average accuracy', value: `${summary.averageAccuracy}%`, icon: Target, color: 'bg-[#EAF6E6] text-success', hint: 'Correct on graded questions' },
          { label: 'Questions', value: formatNumber(questions.length), icon: FileBarChart2, color: 'bg-primary-50 text-primary', hint: `${formatNumber(totalCorrect + totalIncorrect)} graded answers` },
        ].map(({ label, value, icon: Icon, color, hint }) => (
          <Card key={label} className="flex items-center gap-4 p-5">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${color}`}><Icon className="h-6 w-6" /></span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">{label}</p>
              <p className="mt-0.5 text-2xl font-extrabold">{value}</p>
              <p className="truncate text-xs text-muted">{hint}</p>
            </div>
          </Card>
        ))}
      </section>

      {/* Podium summary */}
      {podium.length > 0 && (
        <Card className="overflow-hidden">
          <div className="relative bg-gradient-to-br from-primary-700 via-primary to-secondary p-5 text-white sm:p-6">
            <div className="bg-dots absolute inset-0 opacity-20" />
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#F5C542]">Top performers</p>
                <h2 className="mt-1 text-xl font-extrabold">Winners of this game</h2>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {podium.map((p) => (
                  <div key={p.playerId} className={`flex items-center gap-2.5 rounded-2xl bg-white/12 px-3.5 py-2.5 ring-1 ring-white/15 ${p.rank === 1 ? 'bg-white/20' : ''}`}>
                    <span className="text-lg font-extrabold text-[#F5C542]">#{p.rank}</span>
                    <Avatar avatar={p.avatar} name={p.nickname} size="sm" className="bg-white/20" />
                    <div>
                      <p className="max-w-[120px] truncate text-sm font-extrabold">{p.nickname}</p>
                      <p className="text-xs text-white/75">{formatNumber(p.score)} pts</p>
                    </div>
                    {p.rank === 1 && <Trophy className="h-5 w-5 text-[#F5C542]" />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Charts */}
      <section className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-base font-extrabold">Score distribution</h2>
          <p className="text-xs text-muted">Final score of each player</p>
          <div className="mt-3 h-64 w-full">
            {players.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted">No players joined this game.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scoreBuckets} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="players" name="Players" fill="#6C2BD9" radius={[8, 8, 0, 0]} maxBarSize={46} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-extrabold">Correct vs incorrect answers</h2>
          <p className="text-xs text-muted">Every question attempt by every player</p>
          <div className="mt-3 h-64 w-full">
            {answerMix.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted">No answers were recorded.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={answerMix} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={58} outerRadius={90} paddingAngle={3} strokeWidth={0}>
                    {answerMix.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-extrabold">Accuracy by question</h2>
          <p className="text-xs text-muted">Percentage of correct answers (graded questions only)</p>
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={questionAccuracy} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#77748A' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value) => [`${value}%`, 'Accuracy']} />
                <Bar dataKey="accuracy" name="Accuracy %" fill="#26890C" radius={[8, 8, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-extrabold">Participant performance</h2>
          <p className="text-xs text-muted">Final score of the top players</p>
          <div className="mt-3 h-64 w-full">
            {topPlayers.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted">No player data.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topPlayers} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDE8FA" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#77748A' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={84} tick={{ fontSize: 11, fill: '#242038', fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="score" name="Score" radius={[0, 8, 8, 0]} maxBarSize={18}>
                    {topPlayers.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </section>

      {/* Question analysis */}
      <section>
        <h2 className="mb-3 text-xl font-extrabold">Question analysis</h2>
        {questions.length === 0 ? (
          <EmptyState title="No questions recorded" description="This session has no question data." />
        ) : (
          <QuestionAnalysis questions={questions} />
        )}
      </section>

      {/* Players */}
      <PlayerTable players={players} />

      <div className="no-print flex flex-wrap justify-between gap-3 rounded-3xl bg-white p-5 shadow-soft">
        <Button variant="outline" onClick={() => navigate('/reports')}>
          <ArrowLeft className="h-4 w-4" /> Back to all reports
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/library')}>My library</Button>
          <Button onClick={() => navigate('/dashboard')}>Dashboard</Button>
        </div>
      </div>
    </div>
  );
}

// ================================================================== shared pieces
function QuestionAnalysis({ questions }: { questions: ReportPayload['questions'] }) {
  const [openId, setOpenId] = useState<string | null>(questions[0]?.questionId ?? null);
  return (
    <div className="space-y-3">
      {questions.map((q) => {
        const meta = questionTypeMeta(q.type);
        const graded = !['POLL', 'WORD_CLOUD', 'OPEN_ENDED', 'SLIDE'].includes(q.type);
        const total = q.answered;
        const pctCorrect = total > 0 ? percent(q.correct, total) : 0;
        const pctIncorrect = total > 0 ? percent(q.incorrect, total) : 0;
        const isOpen = openId === q.questionId;
        const maxCount = Math.max(1, ...q.distribution.map((d) => d.count));
        return (
          <Card key={q.questionId} className="overflow-hidden">
            <button type="button" onClick={() => setOpenId(isOpen ? null : q.questionId)} className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-canvas/50 sm:p-5" aria-expanded={isOpen}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-extrabold text-white">{q.order}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold leading-snug sm:text-base">{q.text}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-muted">
                  <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-primary">{meta.label}</span>
                  {graded && q.type !== 'SHORT_ANSWER' ? (
                    <>
                      <span className="text-success">{q.answered > 0 ? Math.round((q.correct / Math.max(1, q.answered)) * 100) : 0}% correct</span>
                      <span className="text-danger">{Math.round((q.incorrect / Math.max(1, q.answered)) * 100)}% incorrect</span>
                    </>
                  ) : (
                    <span>{q.answered} {q.answered === 1 ? 'response' : 'responses'}</span>
                  )}
                  <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> {(q.avgResponseTimeMs / 1000).toFixed(1)}s avg</span>
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {q.answered} answered</span>
                </div>
                {graded && q.type !== 'SHORT_ANSWER' && total > 0 && (
                  <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-canvas">
                    <div className="h-full bg-success" style={{ width: `${pctCorrect}%` }} />
                    <div className="h-full bg-danger" style={{ width: `${pctIncorrect}%` }} />
                  </div>
                )}
              </div>
              <ArrowRight className={`mt-1 h-4 w-4 shrink-0 text-muted transition ${isOpen ? 'rotate-90' : ''}`} />
            </button>

            {isOpen && (
              <div className="border-t border-primary-100/70 bg-canvas/30 p-4 sm:p-5">
                <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Correct answer</p>
                    <p className="mt-1 rounded-2xl bg-success/10 px-3.5 py-2.5 text-sm font-extrabold text-ink">
                      {q.correctAnswerText || (q.type === 'PUZZLE' && q.distribution.length ? 'See order below' : q.type === 'POLL' ? 'Opinion poll - no correct answer' : q.type === 'WORD_CLOUD' ? 'Words collected from players' : q.type === 'OPEN_ENDED' ? 'Open responses - not graded' : q.type === 'SLIDE' ? 'Information slide' : '-')}
                    </p>
                    {q.explanation && (
                      <div className="mt-3 rounded-2xl bg-primary-50 px-3.5 py-2.5">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-primary">Explanation</p>
                        <p className="mt-1 text-sm leading-relaxed text-ink/80">{q.explanation}</p>
                      </div>
                    )}
                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-white px-2 py-3 shadow-soft">
                        <p className="text-xl font-extrabold text-success">{q.correct}</p>
                        <p className="text-[11px] font-bold text-muted">Correct</p>
                      </div>
                      <div className="rounded-2xl bg-white px-2 py-3 shadow-soft">
                        <p className="text-xl font-extrabold text-danger">{q.incorrect}</p>
                        <p className="text-[11px] font-bold text-muted">Incorrect</p>
                      </div>
                      <div className="rounded-2xl bg-white px-2 py-3 shadow-soft">
                        <p className="text-xl font-extrabold text-muted">{q.ungraded}</p>
                        <p className="text-[11px] font-bold text-muted">Ungraded</p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-muted">Answer distribution</p>
                    {q.distribution.length === 0 ? (
                      <p className="mt-2 rounded-2xl bg-white px-3.5 py-4 text-sm text-muted">No answers were submitted for this question.</p>
                    ) : (
                      <div className="mt-2 space-y-2.5">
                        {q.distribution.map((d, i) => {
                          const pct = q.answered > 0 ? Math.round((d.count / q.answered) * 100) : 0;
                          return (
                            <div key={d.optionId || i}>
                              <div className="mb-1 flex items-center justify-between gap-2 text-xs font-bold">
                                <span className="flex min-w-0 items-center gap-1.5 text-ink">
                                  {d.isCorrect && <Check className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={3} />}
                                  <span className="truncate">{d.label || '(empty)'}</span>
                                </span>
                                <span className="shrink-0 text-muted">{d.count} · {pct}%</span>
                              </div>
                              <div className="h-2.5 overflow-hidden rounded-full bg-white">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${(d.count / maxCount) * 100}%` }}
                                  transition={{ duration: 0.4 }}
                                  className={`h-full rounded-full ${d.isCorrect ? 'bg-success' : 'bg-primary-300'}`}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-muted">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 shadow-soft"><Clock className="h-3.5 w-3.5 text-primary" /> Avg response {(q.avgResponseTimeMs / 1000).toFixed(2)}s</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 shadow-soft"><Timer className="h-3.5 w-3.5 text-primary" /> Limit {q.timeLimit}s</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 shadow-soft"><Zap className="h-3.5 w-3.5 text-[#D89E00]" /> {q.points === 2000 ? 'Double points' : q.points === 0 ? 'No points' : '1000 pts'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function PlayerTable({ players }: { players: ReportPayload['players'] }) {
  const [sortKey, setSortKey] = useState<'rank' | 'score' | 'accuracy'>('rank');
  const sorted = useMemo(() => {
    const copy = [...players];
    if (sortKey === 'score') copy.sort((a, b) => b.score - a.score);
    else if (sortKey === 'accuracy') copy.sort((a, b) => b.accuracy - a.accuracy);
    else copy.sort((a, b) => a.rank - b.rank);
    return copy;
  }, [players, sortKey]);

  if (players.length === 0) {
    return (
      <section>
        <h2 className="mb-3 text-xl font-extrabold">Player analysis</h2>
        <EmptyState icon={<Users />} title="No players in this game" description="Nobody joined this session before it ended." />
      </section>
    );
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold">Player analysis</h2>
        <div className="flex items-center gap-2 text-xs font-semibold text-muted">
          Sort by
          <Select value={sortKey} onChange={(e) => setSortKey(e.target.value as 'rank' | 'score' | 'accuracy')} className="h-9 w-36 rounded-xl text-xs" aria-label="Sort players">
            <option value="rank">Final rank</option>
            <option value="score">Score</option>
            <option value="accuracy">Accuracy</option>
          </Select>
        </div>
      </div>
      <Card className="overflow-hidden">
        <div className="hidden grid-cols-[48px_1.6fr_repeat(4,minmax(0,0.7fr))_minmax(0,0.9fr)] gap-3 border-b border-primary-100/70 bg-canvas/60 px-5 py-3 text-[11px] font-extrabold uppercase tracking-wider text-muted md:grid">
          <span>Rank</span>
          <span>Nickname</span>
          <span>Score</span>
          <span>Correct</span>
          <span>Incorrect</span>
          <span>Accuracy</span>
          <span>Avg time</span>
        </div>
        <div className="divide-y divide-primary-100/60">
          {sorted.map((p) => (
            <div key={p.playerId} className="grid grid-cols-[44px_1fr] items-center gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5 md:grid-cols-[48px_1.6fr_repeat(4,minmax(0,0.7fr))_minmax(0,0.9fr)]">
              <span className={`flex h-8 w-8 items-center justify-center rounded-xl text-sm font-extrabold ${p.rank === 1 ? 'bg-[#F5C542] text-ink' : p.rank === 2 ? 'bg-[#D9DCE5] text-ink' : p.rank === 3 ? 'bg-[#E8B48A] text-ink' : 'bg-canvas text-muted'}`}>
                {p.rank}
              </span>
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar avatar={p.avatar} name={p.nickname} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold">{p.nickname}</p>
                  <p className="text-[11px] text-muted md:hidden">{formatNumber(p.score)} pts · {p.correct} correct · {p.incorrect} incorrect · {p.accuracy}% accuracy · {(p.avgResponseTimeMs / 1000).toFixed(1)}s avg</p>
                </div>
              </div>
              <span className="hidden text-sm font-extrabold text-primary md:block">{formatNumber(p.score)}</span>
              <span className="hidden text-sm font-bold text-success md:block">{p.correct}</span>
              <span className="hidden text-sm font-bold text-danger md:block">{p.incorrect}</span>
              <div className="hidden items-center gap-2 md:flex">
                <div className="h-2 w-16 overflow-hidden rounded-full bg-canvas">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, p.accuracy)}%` }} />
                </div>
                <span className="text-sm font-bold">{p.accuracy}%</span>
              </div>
              <span className="hidden text-sm font-semibold text-muted md:block">{(p.avgResponseTimeMs / 1000).toFixed(1)}s</span>
            </div>
          ))}
        </div>
      </Card>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
        <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Accuracy counts graded questions only. Polls, word clouds, open responses and slides are not graded.
      </p>
    </section>
  );
}
