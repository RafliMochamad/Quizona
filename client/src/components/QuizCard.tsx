import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Eye, Globe, Lock, PlayCircle, Sparkles, Users } from 'lucide-react';
import { Badge, CoverImage } from './ui';
import type { Quiz } from '../types';
import { cn } from '../utils/cn';
import { formatNumber, timeAgo } from '../utils/format';

export function QuizStatusBadges({ quiz, className }: { quiz: Quiz; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <Badge variant={quiz.published ? 'success' : 'warning'}>{quiz.published ? 'Published' : 'Draft'}</Badge>
      <Badge variant="muted" className="bg-white/90 text-ink">
        {quiz.visibility === 'PUBLIC' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
        {quiz.visibility === 'PUBLIC' ? 'Public' : 'Private'}
      </Badge>
    </div>
  );
}

export function QuizCard({
  quiz,
  variant = 'grid',
  showCreator = false,
  actions,
  className,
}: {
  quiz: Quiz;
  variant?: 'grid' | 'list';
  showCreator?: boolean;
  actions?: ReactNode;
  className?: string;
}) {
  const questionCount = quiz._count?.questions ?? quiz.questions?.length ?? 0;

  if (variant === 'list') {
    return (
      <div className={cn('group flex flex-col gap-4 rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft transition hover:shadow-card sm:flex-row sm:items-center', className)}>
        <Link to={`/quiz/${quiz.id}`} className="relative block shrink-0 overflow-hidden rounded-2xl">
          <CoverImage src={quiz.coverImage} title={quiz.title} theme={quiz.theme} className="h-36 w-full sm:h-24 sm:w-40" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-bold text-primary">{quiz.category}</span>
            <QuizStatusBadges quiz={quiz} />
          </div>
          <Link to={`/quiz/${quiz.id}`} className="mt-1.5 block">
            <h3 className="truncate text-base font-extrabold transition group-hover:text-primary">{quiz.title}</h3>
          </Link>
          {quiz.description && <p className="mt-0.5 line-clamp-1 text-sm text-muted">{quiz.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> {questionCount} {questionCount === 1 ? 'question' : 'questions'}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Updated {timeAgo(quiz.updatedAt)}</span>
            {showCreator && quiz.creator && <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {quiz.creator.name}</span>}
            <span className="inline-flex items-center gap-1"><PlayCircle className="h-3.5 w-3.5" /> {formatNumber(quiz.playCount)} plays</span>
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
      </div>
    );
  }

  return (
    <div className={cn('group relative flex flex-col overflow-hidden rounded-3xl border border-primary-100/70 bg-white shadow-soft transition duration-200 hover:-translate-y-1 hover:shadow-card', className)}>
      <Link to={`/quiz/${quiz.id}`} className="relative block" aria-label={`Open ${quiz.title}`}>
        <CoverImage src={quiz.coverImage} title={quiz.title} theme={quiz.theme} rounded="rounded-none" className="aspect-[16/9] w-full" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {quiz.published ? <Badge variant="success" className="shadow-soft">Published</Badge> : <Badge variant="warning" className="shadow-soft">Draft</Badge>}
        </div>
        <div className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-ink/70 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
          {quiz.visibility === 'PUBLIC' ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
          {formatNumber(quiz.playCount)} plays
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-primary">{quiz.category}</span>
          <span className="inline-flex items-center gap-1 text-muted"><Clock className="h-3 w-3" /> {timeAgo(quiz.updatedAt)}</span>
        </div>
        <Link to={`/quiz/${quiz.id}`} className="mt-2 block">
          <h3 className="line-clamp-2 text-base font-extrabold leading-snug transition group-hover:text-primary">{quiz.title}</h3>
        </Link>
        {quiz.description ? (
          <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{quiz.description}</p>
        ) : (
          <p className="mt-1 line-clamp-2 text-sm italic text-muted/70">No description yet.</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted">
          <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5 text-primary" /> {questionCount} {questionCount === 1 ? 'question' : 'questions'}</span>
          {showCreator && quiz.creator && (
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {quiz.creator.name}</span>
          )}
        </div>
        {actions && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-primary-100/70 pt-3">{actions}</div>}
      </div>
    </div>
  );
}
