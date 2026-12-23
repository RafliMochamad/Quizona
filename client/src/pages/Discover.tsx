import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Compass, Flame, Search, Sparkles, TrendingUp, Clock, X } from 'lucide-react';
import { Button, EmptyState, Input, Skeleton, Tabs } from '../components/ui';
import { QuizCard } from '../components/QuizCard';
import { quizApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import { CATEGORIES } from '../utils/constants';

type SortKey = 'trending' | 'popular' | 'recent';

export default function Discover() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState<SortKey>('trending');
  const debouncedSearch = useDebounce(search);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['discover', { search: debouncedSearch, category, sort }],
    queryFn: () => quizApi.discover({ search: debouncedSearch || undefined, category: category === 'All' ? undefined : category, sort }),
  });

  const quizzes = data?.quizzes || [];
  const categories = ['All', ...CATEGORIES];

  return (
    <div>
      {/* Hero band */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary-800 via-primary to-secondary pb-16 pt-12 text-white sm:pb-20 sm:pt-16">
        <div className="bg-dots absolute inset-0 opacity-25" />
        <div className="pointer-events-none absolute -left-20 top-0 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-[#D89E00]/25 blur-3xl" />
        <div className="container-page relative text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold">
            <Compass className="h-3.5 w-3.5" /> Public quiz library
          </span>
          <h1 className="mt-4 text-3xl font-extrabold sm:text-5xl">Discover your next quiz</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
            Explore quizzes shared by the Quizora community. Preview them, host a live game or copy one to make it your own.
          </p>
          <div className="mx-auto mt-7 max-w-xl">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, topic or creator..."
                aria-label="Search public quizzes"
                className="h-14 rounded-2xl border-0 pl-12 pr-11 text-base shadow-pop"
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink" aria-label="Clear search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Filters + results */}
      <section className="container-page -mt-8 pb-16">
        <div className="relative rounded-3xl border border-primary-100/70 bg-white p-4 shadow-card sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <Tabs<SortKey>
              value={sort}
              onChange={setSort}
              tabs={[
                { value: 'trending', label: <><Flame className="h-4 w-4" /> Trending</> },
                { value: 'popular', label: <><TrendingUp className="h-4 w-4" /> Popular</> },
                { value: 'recent', label: <><Clock className="h-4 w-4" /> Recently published</> },
              ]}
            />
            <div className="flex items-center gap-2 text-xs font-semibold text-muted">
              {isFetching ? 'Updating...' : `${quizzes.length} ${quizzes.length === 1 ? 'quiz' : 'quizzes'} found`}
            </div>
          </div>
          <div className="scrollbar-thin mt-4 flex gap-2 overflow-x-auto pb-1">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  category === c ? 'bg-primary text-white shadow-soft' : 'bg-canvas text-ink/75 hover:bg-primary-50 hover:text-primary'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-7">
          {isLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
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
            <EmptyState title="Could not load public quizzes" description="Check your connection and try again." action={<Button onClick={() => refetch()}>Try again</Button>} />
          ) : quizzes.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="No quizzes found"
              description={search ? `Nothing matches "${search}"${category !== 'All' ? ` in ${category}` : ''}. Try another search or category.` : 'No public quizzes match this filter yet.'}
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setCategory('All');
                    setSort('trending');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {quizzes.map((quiz, i) => (
                <motion.div key={quiz.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: Math.min(i, 8) * 0.04 }}>
                  <QuizCard
                    quiz={quiz}
                    showCreator
                    actions={
                      <>
                        <Link to={`/quiz/${quiz.id}`} className="flex-1">
                          <Button size="sm" variant="secondary" className="w-full">
                            Preview
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          className="flex-1"
                          onClick={() => navigate(user ? `/quiz/${quiz.id}` : '/login')}
                        >
                          {user ? 'Open' : 'Log in to host'}
                        </Button>
                      </>
                    }
                  />
                </motion.div>
              ))}
            </div>
          )}
        </div>

        {/* CTA band */}
        <div className="relative mt-14 overflow-hidden rounded-4xl bg-gradient-to-br from-primary-700 via-primary to-secondary px-6 py-10 text-center text-white shadow-card sm:px-10">
          <div className="bg-dots absolute inset-0 opacity-25" />
          <div className="relative">
            <Sparkles className="mx-auto h-8 w-8 text-[#F5C542]" />
            <h2 className="mt-3 text-2xl font-extrabold sm:text-3xl">Have a great quiz idea?</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-white/85">Publish it to Discover so other hosts can play it and learn from it.</p>
            <Button className="mt-5 bg-white text-primary hover:bg-primary-50" onClick={() => navigate(user ? '/create' : '/register')}>
              Create a Quiz
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
