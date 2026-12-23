import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ClipboardList,
  Copy,
  Eye,
  FileBarChart2,
  Gamepad2,
  Grid2x2,
  List,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Download,
  X,
} from 'lucide-react';
import { Button, ConfirmDialog, DropdownMenu, EmptyState, Input, PageLoader, Select, Skeleton } from '../components/ui';
import { QuizCard } from '../components/QuizCard';
import { quizApi } from '../services/api';
import type { Quiz } from '../types';
import { CATEGORIES, SORT_OPTIONS } from '../utils/constants';
import { getErrorMessage } from '../utils/format';
import { useDebounce } from '../hooks/useDebounce';

const DATE_FILTERS = [
  { value: 'any', label: 'Any time' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '365', label: 'Last 12 months' },
];

export default function Library() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [status, setStatus] = useState('ALL');
  const [visibility, setVisibility] = useState('ALL');
  const [sort, setSort] = useState('updated');
  const [dateFilter, setDateFilter] = useState('any');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [deleteTarget, setDeleteTarget] = useState<Quiz | null>(null);
  const debouncedSearch = useDebounce(search);

  const params = { search: debouncedSearch || undefined, category: category === 'All' ? undefined : category, status: status === 'ALL' ? undefined : status, visibility: visibility === 'ALL' ? undefined : visibility, sort };
  const { data, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ['library', params], queryFn: () => quizApi.list(params) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['library'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => quizApi.duplicate(id),
    onSuccess: (res) => {
      toast.success(`Duplicated as "${res.quiz.title}"`);
      invalidate();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const publishMutation = useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) => quizApi.publish(id, published),
    onSuccess: (res) => {
      toast.success(res.quiz.published ? 'Quiz published! It is now live in Discover.' : 'Quiz moved back to drafts.');
      invalidate();
    },
    onError: (err) => {
      invalidate();
      toast.error(getErrorMessage(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => quizApi.remove(id),
    onSuccess: () => {
      toast.success('Quiz deleted.');
      setDeleteTarget(null);
      invalidate();
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const quizzes = useMemo(() => {
    const list = data?.quizzes || [];
    if (dateFilter === 'any') return list;
    const cutoff = Date.now() - Number(dateFilter) * 24 * 60 * 60 * 1000;
    return list.filter((q) => new Date(q.updatedAt).getTime() >= cutoff);
  }, [data?.quizzes, dateFilter]);

  const hasFilters = !!search || category !== 'All' || status !== 'ALL' || visibility !== 'ALL' || dateFilter !== 'any' || sort !== 'updated';
  const clearFilters = () => {
    setSearch('');
    setCategory('All');
    setStatus('ALL');
    setVisibility('ALL');
    setSort('updated');
    setDateFilter('any');
  };

  const actionsFor = (quiz: Quiz) => {
    const items = [
      { label: 'Edit quiz', icon: <Pencil />, onClick: () => navigate(`/quiz/${quiz.id}/edit`) },
      { label: 'Host live', icon: <Gamepad2 />, onClick: () => navigate(`/host/${quiz.id}`) },
      { label: 'Assign quiz', icon: <ClipboardList />, onClick: () => navigate(`/assign/${quiz.id}`) },
      { label: 'Preview', icon: <Eye />, onClick: () => navigate(`/quiz/${quiz.id}`) },
      { label: 'Duplicate', icon: <Copy />, onClick: () => duplicateMutation.mutate(quiz.id) },
      {
        label: quiz.published ? 'Unpublish' : 'Publish',
        icon: quiz.published ? <Download /> : <Upload />,
        separatorBefore: true,
        onClick: () => publishMutation.mutate({ id: quiz.id, published: !quiz.published }),
      },
      { label: 'Reports', icon: <FileBarChart2 />, onClick: () => navigate(`/reports?quizId=${quiz.id}`) },
      { label: 'Delete', icon: <Trash2 />, danger: true, separatorBefore: true, onClick: () => setDeleteTarget(quiz) },
    ];
    return items;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">My Library</h1>
          <p className="mt-1 text-sm text-muted">
            {isLoading ? 'Loading your quizzes...' : `${quizzes.length} ${quizzes.length === 1 ? 'quiz' : 'quizzes'}${hasFilters ? ' match your filters' : ' in your collection'}`}
          </p>
        </div>
        <Button onClick={() => navigate('/create')}>
          <Plus className="h-4 w-4" /> Create Quiz
        </Button>
      </div>

      {/* Filters */}
      <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
        <div className="grid gap-3 lg:grid-cols-[1.4fr_repeat(4,minmax(0,1fr))_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search quizzes..." className="pl-10" aria-label="Search quizzes" />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="ALL">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
          </Select>
          <Select value={visibility} onChange={(e) => setVisibility(e.target.value)} aria-label="Filter by visibility">
            <option value="ALL">Public & private</option>
            <option value="PUBLIC">Public</option>
            <option value="PRIVATE">Private</option>
          </Select>
          <Select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by date">
            {DATE_FILTERS.map((d) => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </Select>
          <div className="flex items-center gap-2">
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort quizzes" className="min-w-[150px]">
              {SORT_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </Select>
            <div className="flex shrink-0 rounded-2xl bg-primary-50/80 p-1">
              <button
                type="button"
                onClick={() => setView('grid')}
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                className={`rounded-xl p-2 transition ${view === 'grid' ? 'bg-white text-primary shadow-soft' : 'text-muted hover:text-ink'}`}
              >
                <Grid2x2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('list')}
                aria-label="List view"
                aria-pressed={view === 'list'}
                className={`rounded-xl p-2 transition ${view === 'list' ? 'bg-white text-primary shadow-soft' : 'text-muted hover:text-ink'}`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
        {hasFilters && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">{isFetching ? 'Updating results...' : 'Filters are active.'}</p>
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
              <X className="h-3.5 w-3.5" /> Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Results */}
      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-3xl border border-primary-100/70 bg-white">
              <Skeleton className="aspect-[16/9] w-full rounded-none" />
              <div className="space-y-2 p-4">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <EmptyState title="Could not load your library" description="Check your connection and try again." action={<Button onClick={() => refetch()}>Try again</Button>} />
      ) : quizzes.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon={<Search />}
            title="No quizzes match these filters"
            description="Try a different search term or clear the filters to see all your quizzes."
            action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            icon={<Sparkles />}
            title="Your library is empty"
            description="Create your first quiz, or duplicate a public quiz from Discover to remix it."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => navigate('/create')}>
                  <Plus className="h-4 w-4" /> Create Quiz
                </Button>
                <Button variant="outline" onClick={() => navigate('/discover')}>
                  Explore Discover
                </Button>
              </div>
            }
          />
        )
      ) : view === 'grid' ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {quizzes.map((quiz) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              actions={
                <>
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" className="flex-1" onClick={() => navigate(`/host/${quiz.id}`)}>
                    <Gamepad2 className="h-3.5 w-3.5" /> Host live
                  </Button>
                  <DropdownMenu
                    trigger={
                      <button type="button" className="rounded-xl border-2 border-primary-100 p-2 text-muted transition hover:border-primary-300 hover:text-primary" aria-label={`More actions for ${quiz.title}`}>
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    }
                    items={actionsFor(quiz)}
                  />
                </>
              }
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {quizzes.map((quiz) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              variant="list"
              actions={
                <>
                  <Button size="sm" onClick={() => navigate(`/host/${quiz.id}`)}>
                    <Gamepad2 className="h-3.5 w-3.5" /> Host live
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => navigate(`/quiz/${quiz.id}/edit`)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <DropdownMenu
                    trigger={
                      <button type="button" className="rounded-xl border-2 border-primary-100 p-2 text-muted transition hover:border-primary-300 hover:text-primary" aria-label={`More actions for ${quiz.title}`}>
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    }
                    items={actionsFor(quiz)}
                  />
                </>
              }
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title={`Delete "${deleteTarget?.title || ''}"?`}
        message="This removes the quiz and all of its questions. Hosted game reports are deleted too. This action cannot be undone."
        confirmLabel="Delete quiz"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
