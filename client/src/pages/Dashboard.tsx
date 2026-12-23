import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  Clock,
  Compass,
  FileBarChart2,
  Gamepad2,
  MoreVertical,
  Pencil,
  PlayCircle,
  Plus,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { Badge, Button, Card, DropdownMenu, EmptyState, PageLoader } from '../components/ui';
import { CoverImage } from '../components/ui';
import { dashboardApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDate, formatNumber, timeAgo } from '../utils/format';

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: dashboardApi.get });

  if (isLoading) return <PageLoader label="Loading your dashboard..." />;
  if (isError || !data) {
    return (
      <EmptyState
        title="Could not load your dashboard"
        description="Check that the server is running, then try again."
        action={<Button onClick={() => refetch()}>Try again</Button>}
      />
    );
  }

  const { stats, recentQuizzes, activity } = data;
  const firstName = user?.name.split(' ')[0] || 'there';

  const statCards = [
    { label: 'Quizzes created', value: formatNumber(stats.totalQuizzes), icon: Sparkles, color: 'bg-primary-50 text-primary', hint: `${stats.totalReports} reports saved`, to: '/library' },
    { label: 'Games hosted', value: formatNumber(stats.totalGames), icon: Gamepad2, color: 'bg-[#FDECEF] text-danger', hint: 'Live sessions all time', to: '/reports' },
    { label: 'Total participants', value: formatNumber(stats.totalParticipants), icon: Users, color: 'bg-[#E8F2FD] text-info', hint: `${stats.totalAssignments} assignments`, to: '/reports' },
    { label: 'Average quiz score', value: formatNumber(stats.averageScore), icon: Trophy, color: 'bg-[#FCF5E0] text-[#9a7200]', hint: `${stats.averageAccuracy}% average accuracy`, to: '/reports' },
  ];

  return (
    <div className="space-y-7">
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-primary-700 via-primary to-secondary px-6 py-8 text-white shadow-card sm:px-8">
        <div className="bg-dots absolute inset-0 opacity-25" />
        <div className="absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-20 right-40 h-56 w-56 rounded-full bg-[#D89E00]/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              <Zap className="h-3.5 w-3.5 text-[#F5C542]" /> {formatDate(new Date())}
            </span>
            <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">Welcome back, {firstName}! 👋</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
              {stats.totalQuizzes > 0
                ? 'Your quizzes are ready when you are. Host a live game, assign a self-paced quiz or check your latest reports.'
                : 'Create your first quiz to get started. It takes just a few minutes.'}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:w-[460px]">
            <Button className="h-12 bg-white text-primary hover:bg-primary-50" onClick={() => navigate('/create')}>
              <Plus className="h-4 w-4" /> Create a Quiz
            </Button>
            <Button className="h-12 border-2 border-white/40 bg-white/10 text-white hover:bg-white/20" variant="ghost" onClick={() => navigate('/library')}>
              <PlayCircle className="h-4 w-4" /> Host a Game
            </Button>
            <Button className="h-12 border-2 border-white/40 bg-white/10 text-white hover:bg-white/20" variant="ghost" onClick={() => navigate('/discover')}>
              <Compass className="h-4 w-4" /> Explore Quizzes
            </Button>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon, color, hint, to }, i) => (
          <motion.div key={label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Link to={to}>
              <Card className="group flex h-full items-center gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-card">
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${color}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">{label}</p>
                  <p className="mt-0.5 text-2xl font-extrabold">{value}</p>
                  <p className="truncate text-xs font-medium text-muted">{hint}</p>
                </div>
              </Card>
            </Link>
          </motion.div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        {/* Recent quizzes */}
        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold">Recent quizzes</h2>
              <p className="text-sm text-muted">Your latest drafts and published quizzes.</p>
            </div>
            <Link to="/library" className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {recentQuizzes.length === 0 ? (
            <EmptyState
              icon={<Sparkles />}
              title="No quizzes yet"
              description="Create your first interactive quiz and host a live game in minutes."
              action={
                <Button onClick={() => navigate('/create')}>
                  <Plus className="h-4 w-4" /> Create a Quiz
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {recentQuizzes.map((quiz) => (
                <Card key={quiz.id} className="group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-card">
                  <Link to={`/quiz/${quiz.id}`} className="relative block">
                    <CoverImage src={quiz.coverImage} title={quiz.title} theme={quiz.theme} rounded="rounded-none" className="aspect-[16/9] w-full" />
                    <div className="absolute left-3 top-3 flex gap-1.5">
                      <Badge variant={quiz.published ? 'success' : 'warning'} className="shadow-soft">{quiz.published ? 'Published' : 'Draft'}</Badge>
                      <Badge variant="muted" className="bg-white/90 text-ink">{quiz.visibility === 'PUBLIC' ? 'Public' : 'Private'}</Badge>
                    </div>
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/quiz/${quiz.id}`} className="min-w-0 flex-1">
                        <h3 className="truncate text-base font-extrabold transition group-hover:text-primary">{quiz.title}</h3>
                      </Link>
                      <DropdownMenu
                        trigger={
                          <button type="button" className="rounded-lg p-1.5 text-muted transition hover:bg-canvas hover:text-ink" aria-label={`More options for ${quiz.title}`}>
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        }
                        items={[
                          { label: 'Edit quiz', icon: <Pencil />, onClick: () => navigate(`/quiz/${quiz.id}/edit`) },
                          { label: 'Host live', icon: <Gamepad2 />, onClick: () => navigate(`/host/${quiz.id}`) },
                          { label: 'Assign quiz', icon: <ClipboardList />, onClick: () => navigate(`/assign/${quiz.id}`) },
                          { label: 'View reports', icon: <FileBarChart2 />, separatorBefore: true, onClick: () => navigate('/reports') },
                        ]}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
                      <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> {quiz._count?.questions ?? 0} questions</span>
                      <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {timeAgo(quiz.updatedAt)}</span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-primary-100/70 pt-3">
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button size="sm" className="flex-1" onClick={() => navigate(`/host/${quiz.id}`)}>
                        <PlayCircle className="h-3.5 w-3.5" /> Play
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Right column: activity + quick links */}
        <section className="space-y-6">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold">Recent activity</h2>
              <BarChart3 className="h-5 w-5 text-primary" />
            </div>
            {activity.length === 0 ? (
              <p className="rounded-2xl bg-canvas px-4 py-6 text-center text-sm text-muted">Your quiz edits and hosted games will show up here.</p>
            ) : (
              <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-primary-100">
                {activity.map((a) => (
                  <li key={`${a.type}-${a.id}-${a.at}`} className="relative flex gap-3">
                    <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${a.type === 'quiz' ? 'bg-primary-50 text-primary' : 'bg-[#FCF5E0] text-[#9a7200]'}`}>
                      {a.type === 'quiz' ? <Pencil className="h-4 w-4" /> : <Gamepad2 className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link to={a.type === 'quiz' ? `/quiz/${a.id}` : `/reports/${a.id}`} className="block truncate text-sm font-bold hover:text-primary">
                        {a.title}
                      </Link>
                      <p className="truncate text-xs text-muted">{a.meta} · {timeAgo(a.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="relative bg-gradient-to-br from-primary-700 to-secondary p-5 text-white">
              <div className="bg-dots absolute inset-0 opacity-25" />
              <div className="relative">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15"><ClipboardList className="h-5 w-5" /></span>
                <h3 className="mt-3 text-lg font-extrabold">Self-paced assignments</h3>
                <p className="mt-1 text-sm text-white/80">Share a code and let players complete the quiz on their own schedule.</p>
                <Button size="sm" className="mt-4 bg-white text-primary hover:bg-primary-50" onClick={() => navigate('/assignments')}>
                  Manage assignments <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-primary-100/70">
              <button type="button" onClick={() => navigate('/discover')} className="flex items-center gap-2.5 p-4 text-left transition hover:bg-canvas">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F2FD] text-info"><Compass className="h-4 w-4" /></span>
                <span className="text-sm font-bold">Discover</span>
              </button>
              <button type="button" onClick={() => navigate('/reports')} className="flex items-center gap-2.5 p-4 text-left transition hover:bg-canvas">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF6E6] text-success"><FileBarChart2 className="h-4 w-4" /></span>
                <span className="text-sm font-bold">Reports</span>
              </button>
            </div>
          </Card>
        </section>
      </div>
    </div>
  );
}
