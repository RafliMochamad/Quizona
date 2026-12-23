import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, ChevronDown, Loader2, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { avatarEmoji, themeFor } from '../../utils/constants';

// ------------------------------------------------------------------ Spinner
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-primary', className)} />;
}

export function PageLoader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50">
        <Spinner className="h-7 w-7" />
      </div>
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

// ------------------------------------------------------------------ Button
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'soft' | 'dark';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'iconSm';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white shadow-soft hover:bg-primary-600 active:bg-primary-700',
  secondary: 'bg-primary-50 text-primary hover:bg-primary-100 active:bg-primary-200',
  outline: 'border-2 border-primary-200 bg-white text-ink hover:border-primary-400 hover:bg-primary-50',
  ghost: 'text-ink hover:bg-primary-50 hover:text-primary',
  danger: 'bg-danger text-white shadow-soft hover:bg-[#c8162f] active:bg-[#a81227]',
  success: 'bg-success text-white shadow-soft hover:bg-[#1f720a]',
  soft: 'bg-canvas text-ink hover:bg-primary-50',
  dark: 'bg-ink text-white hover:bg-[#332e4d]',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm gap-1.5 rounded-xl',
  md: 'h-11 px-5 text-sm gap-2 rounded-2xl',
  lg: 'h-13 px-7 text-base gap-2.5 rounded-2xl py-3.5',
  icon: 'h-11 w-11 rounded-2xl',
  iconSm: 'h-9 w-9 rounded-xl',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
});

// ------------------------------------------------------------------ Card
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-3xl border border-primary-100/70 bg-white shadow-soft', className)} {...props}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ Form controls
export const Label = forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(function Label({ className, ...props }, ref) {
  return <label ref={ref} className={cn('mb-1.5 block text-sm font-semibold text-ink', className)} {...props} />;
});

const fieldBase =
  'w-full rounded-2xl border-2 border-primary-100 bg-white px-4 text-sm text-ink placeholder:text-muted/70 transition focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10 disabled:cursor-not-allowed disabled:bg-canvas disabled:opacity-70';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(fieldBase, 'h-11', className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, 'min-h-[96px] py-3 leading-relaxed', className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(fieldBase, 'h-11 cursor-pointer appearance-none pr-10', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
    </div>
  );
});

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label?: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && <Label htmlFor={htmlFor}>{label}</Label>}
      {children}
      {error ? <p className="mt-1.5 text-xs font-medium text-danger">{error}</p> : hint ? <p className="mt-1.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

// ------------------------------------------------------------------ Badge
type BadgeVariant = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'muted' | 'dark';

const badgeVariants: Record<BadgeVariant, string> = {
  default: 'bg-canvas text-ink',
  primary: 'bg-primary-50 text-primary',
  success: 'bg-green-50 text-success',
  warning: 'bg-amber-50 text-[#9a7200]',
  danger: 'bg-red-50 text-danger',
  info: 'bg-blue-50 text-info',
  muted: 'bg-gray-100 text-muted',
  dark: 'bg-ink text-white',
};

export function Badge({ className, variant = 'default', children }: { className?: string; variant?: BadgeVariant; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold', badgeVariants[variant], className)}>
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ Avatar
const avatarSizes = {
  xs: 'h-7 w-7 text-base',
  sm: 'h-9 w-9 text-lg',
  md: 'h-11 w-11 text-2xl',
  lg: 'h-14 w-14 text-3xl',
  xl: 'h-20 w-20 text-5xl',
};

export function Avatar({
  avatar,
  name,
  size = 'md',
  className,
  ring,
}: {
  avatar?: string | null;
  name?: string;
  size?: keyof typeof avatarSizes;
  className?: string;
  ring?: boolean;
}) {
  const isKey = !!avatar && /^[a-z]+$/.test(avatar);
  return (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary-50 to-primary-100 font-bold leading-none text-primary',
        avatarSizes[size],
        ring && 'ring-4 ring-white',
        className,
      )}
      aria-label={name}
    >
      {isKey ? (
        <span aria-hidden>{avatarEmoji(avatar)}</span>
      ) : avatar ? (
        <img src={avatar} alt={name || 'Avatar'} className="h-full w-full object-cover" />
      ) : (
        <span className="text-[0.6em]">{(name || '?').slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

// ------------------------------------------------------------------ CoverImage
const coverEmojis: Record<string, string> = {
  space: '🚀',
  world: '🌍',
  code: '💻',
  animals: '🦁',
  brain: '🧠',
  default: '✨',
};

export function CoverImage({
  src,
  title,
  theme,
  className,
  emoji,
  rounded = 'rounded-2xl',
}: {
  src?: string | null;
  title?: string;
  theme?: string | null;
  className?: string;
  emoji?: string;
  rounded?: string;
}) {
  const t = themeFor(theme);
  const key = Object.keys(coverEmojis).find((k) => src?.includes(`/covers/${k}.svg`)) || 'default';
  if (src) {
    return (
      <div className={cn('relative overflow-hidden bg-primary-50', rounded, className)}>
        <img src={src} alt={title || 'Quiz cover'} className="h-full w-full object-cover" loading="lazy" />
      </div>
    );
  }
  return (
    <div
      className={cn('relative flex items-center justify-center overflow-hidden', rounded, className)}
      style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
    >
      <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/15" />
      <div className="absolute -bottom-10 -left-6 h-32 w-32 rounded-full bg-white/10" />
      <div className="bg-dots absolute inset-0 opacity-40" />
      <span className="relative text-4xl drop-shadow-sm" aria-hidden>
        {emoji || coverEmojis[key] || '✨'}
      </span>
      {title && <span className="sr-only">{title}</span>}
    </div>
  );
}

// ------------------------------------------------------------------ ProgressBar
export function ProgressBar({ value, className, barClassName }: { value: number; className?: string; barClassName?: string }) {
  return (
    <div className={cn('h-2.5 w-full overflow-hidden rounded-full bg-primary-100/70', className)}>
      <div className={cn('h-full rounded-full bg-primary transition-all duration-300', barClassName)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

// ------------------------------------------------------------------ Switch
export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-primary-100',
      )}
    >
      <span className={cn('inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-1')} />
    </button>
  );
}

// ------------------------------------------------------------------ Modal
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-ink/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className={cn('relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-4xl bg-white shadow-pop sm:rounded-4xl', widths[size])}
          >
            {(title || description) && (
              <div className="flex items-start justify-between gap-4 border-b border-primary-100/70 px-6 py-5">
                <div>
                  {title && <h2 className="text-lg font-extrabold">{title}</h2>}
                  {description && <p className="mt-1 text-sm text-muted">{description}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="-mr-1 -mt-1 rounded-xl p-2 text-muted transition hover:bg-canvas hover:text-ink"
                  aria-label="Close dialog"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            )}
            <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-primary-100/70 bg-canvas/60 px-6 py-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// ------------------------------------------------------------------ ConfirmDialog
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', danger ? 'bg-red-50 text-danger' : 'bg-primary-50 text-primary')}>
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold">{title}</h3>
          {message && <div className="mt-1.5 text-sm leading-relaxed text-muted">{message}</div>}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ DropdownMenu
export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}

export function DropdownMenu({ trigger, items, align = 'right', className }: { trigger: ReactNode; items: MenuItem[]; align?: 'left' | 'right'; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn('relative inline-block', className)}>
      <div
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {trigger}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.12 }}
            className={cn(
              'absolute z-50 mt-2 min-w-[190px] overflow-hidden rounded-2xl border border-primary-100 bg-white p-1.5 shadow-card',
              align === 'right' ? 'right-0' : 'left-0',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {items.map((item, i) => (
              <div key={`${item.label}-${i}`}>
                {item.separatorBefore && <div className="my-1.5 h-px bg-primary-100/70" />}
                <button
                  type="button"
                  disabled={item.disabled}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition hover:bg-canvas disabled:pointer-events-none disabled:opacity-40',
                    item.danger ? 'text-danger hover:bg-red-50' : 'text-ink',
                  )}
                >
                  {item.icon && <span className="shrink-0 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>}
                  {item.label}
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ------------------------------------------------------------------ Tabs
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { value: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-primary-50/80 p-1', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition',
            value === tab.value ? 'bg-white text-primary shadow-soft' : 'text-muted hover:text-ink',
          )}
        >
          {tab.label}
          {tab.count !== undefined && <span className="rounded-full bg-primary-100/70 px-1.5 text-[11px] font-bold text-primary">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ EmptyState
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-primary-100 bg-white/60 px-6 py-14 text-center', className)}>
      {icon && <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary-50 text-primary [&>svg]:h-8 [&>svg]:w-8">{icon}</div>}
      <h3 className="text-lg font-extrabold">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ Skeleton
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-2xl bg-primary-50', className)} />;
}

// ------------------------------------------------------------------ Checkbox row
export function Checkbox({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string }) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2.5 text-sm font-medium', className)}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition',
          checked ? 'border-primary bg-primary text-white' : 'border-primary-200 bg-white',
        )}
      >
        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </button>
      {label}
    </label>
  );
}
