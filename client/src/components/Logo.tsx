import { Link } from 'react-router-dom';
import { cn } from '../utils/cn';

export function Logo({ className, to = '/', light = false, compact = false }: { className?: string; to?: string; light?: boolean; compact?: boolean }) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2.5', className)} aria-label="Quizora home">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary shadow-soft">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden>
          <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H12l-4 4v-4H7.5A2.5 2.5 0 0 1 5 12.5v-6Z" fill="white" />
          <path d="M10.6 7.6 9 11.4h1.9l-.5 2.9 2.6-4.3h-1.9l.5-2.4h-.95Z" fill="#6C2BD9" />
        </svg>
        <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-[#D89E00]" />
      </span>
      {!compact && <span className={cn('text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>Quizora</span>}
    </Link>
  );
}
