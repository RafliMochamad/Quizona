import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Cloud,
  Copy,
  Diamond,
  Eye,
  Globe,
  GripVertical,
  ImagePlus,
  ListChecks,
  Loader2,
  Lock,
  MessageSquareText,
  Palette,
  PlayCircle,
  Plus,
  Presentation,
  Puzzle,
  Save,
  Scale,
  Square,
  TextCursorInput,
  Timer,
  Trash2,
  Triangle,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { Badge, Button, ConfirmDialog, CoverImage, Field, Input, Modal, PageLoader, Select, Spinner, Textarea } from '../components/ui';
import { quizApi, uploadApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import type { QuestionType, QuizInput, Visibility } from '../types';
import { ANSWER_STYLES, CATEGORIES, LANGUAGES, POINT_OPTIONS, QUESTION_TIMES, QUESTION_TYPES, THEMES, questionTypeMeta, themeFor } from '../utils/constants';
import { cn } from '../utils/cn';
import { getErrorMessage } from '../utils/format';

// ------------------------------------------------------------------ editor types
interface OptionDraft {
  key: string;
  text: string;
  isCorrect: boolean;
}

interface QuestionDraft {
  key: string;
  id?: string;
  type: QuestionType;
  text: string;
  imageUrl: string | null;
  timeLimit: number;
  points: number;
  explanation: string;
  acceptedAnswers: string[];
  options: OptionDraft[];
}

interface MetaDraft {
  title: string;
  description: string;
  coverImage: string | null;
  category: string;
  visibility: Visibility;
  language: string;
  theme: string;
  published: boolean;
}

type GradedType = 'QUIZ' | 'TRUE_FALSE' | 'PUZZLE' | 'SHORT_ANSWER';
const GRADED: QuestionType[] = ['QUIZ', 'TRUE_FALSE', 'PUZZLE', 'SHORT_ANSWER'];
const OPTION_TYPES: QuestionType[] = ['QUIZ', 'TRUE_FALSE', 'POLL', 'PUZZLE'];
const COVER_PRESETS = [
  { url: '/covers/space.svg', label: 'Space' },
  { url: '/covers/world.svg', label: 'World' },
  { url: '/covers/code.svg', label: 'Code' },
  { url: '/covers/animals.svg', label: 'Animals' },
  { url: '/covers/brain.svg', label: 'Brain' },
];

const TYPE_ICONS: Record<QuestionType, typeof ListChecks> = {
  QUIZ: ListChecks,
  TRUE_FALSE: Scale,
  POLL: BarChart3,
  PUZZLE: Puzzle,
  SHORT_ANSWER: TextCursorInput,
  OPEN_ENDED: MessageSquareText,
  WORD_CLOUD: Cloud,
  SLIDE: Presentation,
};

const TYPE_COLORS: Record<QuestionType, string> = {
  QUIZ: 'bg-primary-50 text-primary',
  TRUE_FALSE: 'bg-[#E8F2FD] text-info',
  POLL: 'bg-[#FCF5E0] text-[#9a7200]',
  PUZZLE: 'bg-[#FDECEF] text-danger',
  SHORT_ANSWER: 'bg-[#EAF6E6] text-success',
  OPEN_ENDED: 'bg-[#F3EEFE] text-secondary',
  WORD_CLOUD: 'bg-[#E8F2FD] text-info',
  SLIDE: 'bg-canvas text-ink',
};

const uid = () => Math.random().toString(36).slice(2, 10);
const isGraded = (t: QuestionType) => GRADED.includes(t);

function defaultOptions(type: QuestionType): OptionDraft[] {
  switch (type) {
    case 'QUIZ':
      return [0, 1, 2, 3].map(() => ({ key: uid(), text: '', isCorrect: false }));
    case 'TRUE_FALSE':
      return [
        { key: uid(), text: 'True', isCorrect: true },
        { key: uid(), text: 'False', isCorrect: false },
      ];
    case 'POLL':
    case 'PUZZLE':
      return [0, 1, 2].map(() => ({ key: uid(), text: '', isCorrect: false }));
    default:
      return [];
  }
}

function newQuestion(type: QuestionType = 'QUIZ'): QuestionDraft {
  return {
    key: uid(),
    type,
    text: '',
    imageUrl: null,
    timeLimit: 20,
    points: isGraded(type) ? 1000 : 0,
    explanation: '',
    acceptedAnswers: [],
    options: defaultOptions(type),
  };
}

function emptyMeta(): MetaDraft {
  return { title: '', description: '', coverImage: null, category: 'General', visibility: 'PRIVATE', language: 'en', theme: 'purple', published: false };
}

/** Trim and shape the draft into the exact payload the API expects. */
function toPayload(meta: MetaDraft, questions: QuestionDraft[], published?: boolean): QuizInput {
  return {
    title: meta.title.trim() || 'Untitled quiz',
    description: meta.description.trim(),
    coverImage: meta.coverImage || null,
    category: meta.category,
    visibility: meta.visibility,
    language: meta.language,
    theme: meta.theme,
    published: published ?? meta.published,
    questions: questions.map((q, i) => ({
      id: q.id,
      type: q.type,
      text: q.text.trim(),
      imageUrl: q.imageUrl || null,
      timeLimit: q.timeLimit,
      points: isGraded(q.type) ? q.points : 0,
      explanation: q.explanation.trim() || null,
      acceptedAnswers: q.type === 'SHORT_ANSWER' ? q.acceptedAnswers.map((a) => a.trim()).filter(Boolean) : undefined,
      order: i,
      options: OPTION_TYPES.includes(q.type)
        ? q.options.map((o, oi) => ({
            id: o.key.length > 15 ? o.key : undefined,
            text: q.type === 'TRUE_FALSE' ? (oi === 0 ? 'True' : 'False') : o.text.trim(),
            isCorrect: q.type === 'QUIZ' || q.type === 'TRUE_FALSE' ? o.isCorrect : false,
            order: oi,
          }))
        : [],
    })),
  };
}

function snapshotOf(meta: MetaDraft, questions: QuestionDraft[]): string {
  const p = toPayload(meta, questions);
  return JSON.stringify({ ...p, published: undefined });
}

function validateQuiz(meta: MetaDraft, questions: QuestionDraft[]): string[] {
  const errors: string[] = [];
  if (meta.title.trim().length < 3) errors.push('Quiz title must be at least 3 characters.');
  if (questions.length === 0) errors.push('Add at least one question.');
  questions.forEach((q, i) => {
    const n = i + 1;
    if (!q.text.trim()) errors.push(`Question ${n}: add question text.`);
    if (q.type === 'QUIZ') {
      if (q.options.filter((o) => o.text.trim()).length < 2) errors.push(`Question ${n}: add at least 2 answer options.`);
      if (!q.options.some((o) => o.isCorrect && o.text.trim())) errors.push(`Question ${n}: select a correct answer.`);
    }
    if (q.type === 'TRUE_FALSE' && q.options.filter((o) => o.isCorrect).length !== 1) errors.push(`Question ${n}: select whether True or False is correct.`);
    if (q.type === 'POLL' && q.options.filter((o) => o.text.trim()).length < 2) errors.push(`Question ${n}: a poll needs at least 2 options.`);
    if (q.type === 'PUZZLE' && q.options.filter((o) => o.text.trim()).length < 2) errors.push(`Question ${n}: a puzzle needs at least 2 items.`);
    if (q.type === 'SHORT_ANSWER' && q.acceptedAnswers.filter((a) => a.trim()).length === 0) errors.push(`Question ${n}: add at least one accepted answer.`);
  });
  return errors;
}

function draftFromQuiz(quiz: any): { meta: MetaDraft; questions: QuestionDraft[] } {
  const meta: MetaDraft = {
    title: quiz.title || '',
    description: quiz.description || '',
    coverImage: quiz.coverImage || null,
    category: quiz.category || 'General',
    visibility: quiz.visibility || 'PRIVATE',
    language: quiz.language || 'en',
    theme: quiz.theme || 'purple',
    published: !!quiz.published,
  };
  const questions: QuestionDraft[] = (quiz.questions || []).map((q: any) => ({
    key: q.id || uid(),
    id: q.id,
    type: q.type as QuestionType,
    text: q.text || '',
    imageUrl: q.imageUrl || null,
    timeLimit: q.timeLimit || 20,
    points: q.points ?? 1000,
    explanation: q.explanation || '',
    acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(String) : [],
    options: (q.options || []).map((o: any) => ({ key: o.id || uid(), text: o.text || '', isCorrect: !!o.isCorrect })),
  }));
  return { meta, questions };
}

// ================================================================== component
export default function QuizEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [meta, setMeta] = useState<MetaDraft>(emptyMeta);
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [initialized, setInitialized] = useState(isNew);
  const [saving, setSaving] = useState<null | 'draft' | 'publish' | 'host'>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewReveal, setPreviewReveal] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState<null | 'cover' | 'question'>(null);
  const [acceptedInput, setAcceptedInput] = useState('');
  const questionFileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['quiz', id],
    queryFn: () => quizApi.get(id!),
    enabled: !!id,
    refetchOnWindowFocus: false,
  });

  // Initialize a new quiz with one starter question once.
  useEffect(() => {
    if (isNew && !initialized) {
      const q = newQuestion('QUIZ');
      setQuestions([q]);
      setActiveKey(q.key);
      setSavedSnapshot(snapshotOf(emptyMeta(), [q]));
      setInitialized(true);
    }
  }, [isNew, initialized]);

  // Load an existing quiz into the editor once.
  useEffect(() => {
    if (isNew || !data) return;
    if (data.isOwner === false) {
      setLoadError('You can only edit your own quizzes.');
      return;
    }
    if (initialized) return;
    const { meta: m, questions: qs } = draftFromQuiz(data.quiz);
    setMeta(m);
    setQuestions(qs);
    setActiveKey(qs[0]?.key ?? null);
    setSavedSnapshot(snapshotOf(m, qs));
    setInitialized(true);
  }, [data, isNew, initialized]);

  const snapshot = useMemo(() => snapshotOf(meta, questions), [meta, questions]);
  const dirty = initialized && snapshot !== savedSnapshot;
  const activeIndex = Math.max(0, questions.findIndex((q) => q.key === activeKey));
  const active = questions[activeIndex] || null;

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // ---------------------------------------------------------------- mutations on draft
  const patchMeta = (patch: Partial<MetaDraft>) => setMeta((m) => ({ ...m, ...patch }));

  const updateQuestion = useCallback(
    (key: string, updater: (q: QuestionDraft) => QuestionDraft) => {
      setQuestions((qs) => qs.map((q) => (q.key === key ? updater(q) : q)));
    },
    [],
  );

  const patchQuestion = (key: string, patch: Partial<QuestionDraft>) => updateQuestion(key, (q) => ({ ...q, ...patch }));

  const changeType = (key: string, type: QuestionType) => {
    updateQuestion(key, (q) => {
      if (q.type === type) return q;
      let options: OptionDraft[];
      if (type === 'TRUE_FALSE') options = defaultOptions('TRUE_FALSE');
      else if (type === 'QUIZ') {
        const existing = q.options.filter((o) => OPTION_TYPES.includes(q.type) && o.text.trim());
        options = existing.length >= 2 ? existing.map((o) => ({ ...o, isCorrect: o.isCorrect && q.type === 'QUIZ' })) : defaultOptions('QUIZ');
        while (options.length < 2) options.push({ key: uid(), text: '', isCorrect: false });
      } else if (type === 'POLL' || type === 'PUZZLE') {
        const existing = q.options.filter((o) => o.text.trim()).map((o) => ({ ...o, isCorrect: false }));
        options = existing.length >= 2 ? existing : defaultOptions(type);
      } else options = [];
      const points = isGraded(type) ? (q.points > 0 ? q.points : 1000) : 0;
      return { ...q, type, options, points };
    });
  };

  const addQuestion = (type: QuestionType = 'QUIZ') => {
    const q = newQuestion(type);
    setQuestions((qs) => [...qs, q]);
    setActiveKey(q.key);
  };

  const duplicateQuestion = (key: string) => {
    const src = questions.find((q) => q.key === key);
    if (!src) return;
    const copy: QuestionDraft = { ...src, key: uid(), id: undefined, options: src.options.map((o) => ({ ...o, key: uid() })), acceptedAnswers: [...src.acceptedAnswers] };
    const idx = questions.findIndex((q) => q.key === key);
    setQuestions((qs) => [...qs.slice(0, idx + 1), copy, ...qs.slice(idx + 1)]);
    setActiveKey(copy.key);
    toast.success('Question duplicated');
  };

  const removeQuestion = (key: string) => {
    setQuestions((qs) => {
      const idx = qs.findIndex((q) => q.key === key);
      if (idx < 0) return qs;
      const next = qs.filter((q) => q.key !== key);
      if (key === activeKey) {
        const neighbor = next[Math.min(idx, next.length - 1)];
        setActiveKey(neighbor?.key ?? null);
      }
      return next;
    });
    setDeleteKey(null);
    toast.success('Question deleted');
  };

  const moveQuestion = (from: number, to: number) => {
    setQuestions((qs) => {
      if (from === to || from < 0 || to < 0 || from >= qs.length || to >= qs.length) return qs;
      const next = [...qs];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  };

  const moveActive = (dir: -1 | 1) => {
    const to = activeIndex + dir;
    if (to < 0 || to >= questions.length) return;
    moveQuestion(activeIndex, to);
  };

  // Option helpers
  const addOption = (key: string) => {
    updateQuestion(key, (q) => (OPTION_TYPES.includes(q.type) && q.options.length < 6 ? { ...q, options: [...q.options, { key: uid(), text: '', isCorrect: false }] } : q));
  };
  const removeOption = (key: string, optKey: string) => {
    updateQuestion(key, (q) => {
      const min = 2;
      if (q.options.length <= min) return q;
      return { ...q, options: q.options.filter((o) => o.key !== optKey) };
    });
  };
  const patchOption = (key: string, optKey: string, patch: Partial<OptionDraft>) => {
    updateQuestion(key, (q) => ({ ...q, options: q.options.map((o) => (o.key === optKey ? { ...o, ...patch } : o)) }));
  };
  const toggleCorrect = (key: string, optKey: string) => {
    updateQuestion(key, (q) => {
      if (q.type === 'TRUE_FALSE') return { ...q, options: q.options.map((o) => ({ ...o, isCorrect: o.key === optKey })) };
      if (q.type === 'QUIZ') return { ...q, options: q.options.map((o) => (o.key === optKey ? { ...o, isCorrect: !o.isCorrect } : o)) };
      return q;
    });
  };
  const moveOption = (key: string, optKey: string, dir: -1 | 1) => {
    updateQuestion(key, (q) => {
      const idx = q.options.findIndex((o) => o.key === optKey);
      const to = idx + dir;
      if (idx < 0 || to < 0 || to >= q.options.length) return q;
      const options = [...q.options];
      const [item] = options.splice(idx, 1);
      options.splice(to, 0, item!);
      return { ...q, options };
    });
  };

  // Short answer accepted list
  const addAccepted = () => {
    if (!active) return;
    const value = acceptedInput.trim();
    if (!value) return;
    if (active.acceptedAnswers.some((a) => a.toLowerCase() === value.toLowerCase())) {
      setAcceptedInput('');
      return;
    }
    if (active.acceptedAnswers.length >= 10) {
      toast.error('You can add up to 10 accepted answers.');
      return;
    }
    patchQuestion(active.key, { acceptedAnswers: [...active.acceptedAnswers, value] });
    setAcceptedInput('');
  };

  // Image uploads
  const handleUpload = async (file: File | undefined, kind: 'cover' | 'question') => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp|svg\+xml)$/.test(file.type)) {
      toast.error('Use a PNG, JPG, GIF, WEBP or SVG image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('That image is larger than 8 MB.');
      return;
    }
    setUploading(kind);
    try {
      const res = await uploadApi.image(file);
      if (kind === 'cover') patchMeta({ coverImage: res.url });
      else if (active) patchQuestion(active.key, { imageUrl: res.url });
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUploading(null);
    }
  };

  // ---------------------------------------------------------------- save / publish
  const invalidate = (quizId?: string) => {
    queryClient.invalidateQueries({ queryKey: ['library'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['discover'] });
    if (quizId) queryClient.invalidateQueries({ queryKey: ['quiz', quizId] });
  };

  const save = async (options: { publish?: boolean; host?: boolean } = {}): Promise<string | null> => {
    const publishFlag = options.publish ?? meta.published;
    setSaving(options.host ? 'host' : options.publish !== undefined ? 'publish' : 'draft');
    try {
      const payload = toPayload(meta, questions, publishFlag);
      if (isNew) {
        const res = await quizApi.create(payload);
        invalidate(res.quiz.id);
        toast.success(options.publish ? 'Quiz published!' : 'Quiz created and saved as a draft.');
        if (options.host) navigate(`/host/${res.quiz.id}`);
        else navigate(`/quiz/${res.quiz.id}/edit`, { replace: true });
        return res.quiz.id;
      }
      const res = await quizApi.update(id!, payload);
      const savedMeta: MetaDraft = { ...meta, title: res.quiz.title, published: res.quiz.published };
      setMeta(savedMeta);
      setSavedSnapshot(snapshotOf(savedMeta, questions));
      invalidate(id);
      if (options.publish) {
        toast.success(meta.published ? 'Changes saved. Your published quiz is updated.' : 'Quiz published! It is now live in Discover.');
      } else if (options.publish === false) {
        toast.success('Quiz unpublished and moved to drafts.');
      } else {
        toast.success('Changes saved.');
      }
      if (options.host) navigate(`/host/${res.quiz.id}`);
      return res.quiz.id;
    } catch (err) {
      toast.error(getErrorMessage(err));
      invalidate(id);
      return null;
    } finally {
      setSaving(null);
    }
  };

  const handlePublish = async () => {
    const problems = validateQuiz(meta, questions);
    if (problems.length) {
      setErrors(problems);
      return;
    }
    // Publishing a brand-new quiz or a draft. If it is already published this saves the updates.
    await save({ publish: true });
  };

  const handleHost = async () => {
    const problems = validateQuiz(meta, questions);
    if (problems.length) {
      setErrors(problems);
      return;
    }
    if (dirty || isNew) await save({ host: true });
    else navigate(`/host/${id}`);
  };

  const openPreview = () => {
    setPreviewIndex(Math.min(activeIndex, Math.max(0, questions.length - 1)));
    setPreviewReveal(false);
    setPreviewOpen(true);
  };

  // ---------------------------------------------------------------- render guards
  if (!isNew && isLoading) return <PageLoader label="Loading quiz editor..." />;
  if (loadError || (!isNew && data && data.isOwner === false)) {
    return (
      <div className="mx-auto max-w-md rounded-4xl border border-primary-100/70 bg-white p-8 text-center shadow-soft">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-red-50 text-danger"><Lock className="h-7 w-7" /></div>
        <h1 className="mt-4 text-xl font-extrabold">Cannot edit this quiz</h1>
        <p className="mt-2 text-sm text-muted">{loadError || 'You can only edit your own quizzes.'}</p>
        <Button className="mt-6" onClick={() => navigate('/library')}>Back to my library</Button>
      </div>
    );
  }
  if (!isNew && data === undefined && !isLoading) {
    return (
      <div className="mx-auto max-w-md rounded-4xl border border-primary-100/70 bg-white p-8 text-center shadow-soft">
        <h1 className="text-xl font-extrabold">Quiz not found</h1>
        <p className="mt-2 text-sm text-muted">It may have been deleted.</p>
        <Button className="mt-6" onClick={() => navigate('/library')}>Back to my library</Button>
      </div>
    );
  }

  const metaInfo = active ? questionTypeMeta(active.type) : null;
  const deleting = deleteKey ? questions.find((q) => q.key === deleteKey) : null;
  const previewQ = questions[previewIndex];

  return (
    <div className="space-y-5 pb-10">
      {/* ============================================================ Header */}
      <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => navigate('/library')} className="rounded-2xl border-2 border-primary-100 p-2.5 text-muted transition hover:border-primary-300 hover:text-primary" aria-label="Back to library">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-extrabold sm:text-2xl">{meta.title.trim() || (isNew ? 'Create a new quiz' : 'Untitled quiz')}</h1>
                <Badge variant={meta.published ? 'success' : 'warning'}>{meta.published ? 'Published' : 'Draft'}</Badge>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-muted">
                {dirty ? (
                  <><span className="h-2 w-2 rounded-full bg-[#D89E00]" /> Unsaved changes</>
                ) : (
                  <><Check className="h-3.5 w-3.5 text-success" /> All changes saved</>
                )}
                <span>· {questions.length} {questions.length === 1 ? 'question' : 'questions'}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={openPreview} disabled={questions.length === 0}>
              <Eye className="h-4 w-4" /> Preview
            </Button>
            <Button variant="secondary" size="sm" loading={saving === 'draft'} disabled={!!saving} onClick={() => save({})}>
              <Save className="h-4 w-4" /> {meta.published ? 'Save changes' : 'Save draft'}
            </Button>
            {meta.published ? (
              <>
                <Button variant="outline" size="sm" loading={saving === 'publish'} disabled={!!saving} onClick={() => save({ publish: false })}>
                  <Lock className="h-4 w-4" /> Unpublish
                </Button>
                <Button size="sm" loading={saving === 'host'} disabled={!!saving} onClick={handleHost}>
                  <PlayCircle className="h-4 w-4" /> Host live
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" loading={saving === 'publish'} disabled={!!saving} onClick={handlePublish}>
                  <Globe className="h-4 w-4" /> Publish quiz
                </Button>
                <Button variant="outline" size="sm" loading={saving === 'host'} disabled={!!saving} onClick={handleHost}>
                  <PlayCircle className="h-4 w-4" /> Host live
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ============================================================ 3-column workspace */}
      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[270px_minmax(0,1fr)_320px] xl:items-start">
        {/* ---------------- LEFT: question list ---------------- */}
        <aside className="hidden xl:block xl:sticky xl:top-[92px]">
          <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold">Questions</h2>
                <p className="text-[11px] text-muted">Drag to reorder</p>
              </div>
              <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-extrabold text-primary">{questions.length}</span>
            </div>
            <div className="scrollbar-thin max-h-[calc(100vh-280px)] space-y-2 overflow-y-auto pr-1">
              {questions.map((q, i) => {
                const Icon = TYPE_ICONS[q.type];
                const isActive = q.key === activeKey;
                return (
                  <div
                    key={q.key}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(i);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(i));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIndex !== i) setDragOverIndex(i);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                      if (Number.isInteger(from) && from !== i) moveQuestion(from, i);
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onClick={() => setActiveKey(q.key)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setActiveKey(q.key);
                    }}
                    className={cn(
                      'group flex cursor-pointer items-start gap-2 rounded-2xl border-2 p-2.5 transition',
                      isActive ? 'border-primary bg-primary-50/70' : 'border-transparent bg-canvas/70 hover:border-primary-100 hover:bg-canvas',
                      dragOverIndex === i && dragIndex !== null && dragIndex !== i && 'border-dashed border-primary',
                      dragIndex === i && 'opacity-50',
                    )}
                  >
                    <GripVertical className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-muted/50" />
                    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold', isActive ? 'bg-primary text-white' : 'bg-white text-primary')}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className={cn('truncate text-xs font-bold', q.text.trim() ? 'text-ink' : 'italic text-muted/70')}>{q.text.trim() || 'Untitled question'}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-muted">
                        <Icon className="h-3 w-3" /> {questionTypeMeta(q.type).label} · {q.timeLimit}s
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateQuestion(q.key);
                        }}
                        className="rounded-md p-1 text-muted hover:bg-white hover:text-primary"
                        aria-label={`Duplicate question ${i + 1}`}
                        title="Duplicate"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteKey(q.key);
                        }}
                        className="rounded-md p-1 text-muted hover:bg-red-50 hover:text-danger"
                        aria-label={`Delete question ${i + 1}`}
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {questions.length === 0 && <p className="rounded-2xl border-2 border-dashed border-primary-100 px-3 py-6 text-center text-xs text-muted">No questions yet.</p>}
            </div>
            <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => addQuestion('QUIZ')}>
              <Plus className="h-4 w-4" /> Add question
            </Button>
          </div>
        </aside>

        {/* ---------------- CENTER: active question editor ---------------- */}
        <main className="min-w-0 space-y-4">
          {/* Mobile question strip */}
          <div className="flex gap-2 overflow-x-auto pb-1 xl:hidden">
            {questions.map((q, i) => (
              <button
                key={q.key}
                type="button"
                onClick={() => setActiveKey(q.key)}
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold transition',
                  q.key === activeKey ? 'bg-primary text-white shadow-soft' : 'bg-white text-muted ring-1 ring-primary-100',
                )}
                aria-label={`Question ${i + 1}`}
              >
                {i + 1}
              </button>
            ))}
            <button type="button" onClick={() => addQuestion('QUIZ')} className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white px-3 text-xs font-bold text-primary ring-1 ring-primary-100" aria-label="Add question">
              <Plus className="h-4 w-4" /> Add
            </button>
          </div>

          {!active || !metaInfo ? (
            <div className="rounded-3xl border-2 border-dashed border-primary-100 bg-white/70 px-6 py-14 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary"><ListChecks className="h-7 w-7" /></div>
              <h2 className="mt-4 text-lg font-extrabold">Add your first question</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Pick a question type to start building your quiz.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {QUESTION_TYPES.slice(0, 4).map((t) => (
                  <Button key={t.value} size="sm" variant="secondary" onClick={() => addQuestion(t.value)}>{t.label}</Button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Question header: type picker */}
              <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold">Question {activeIndex + 1} <span className="font-semibold text-muted">of {questions.length}</span></h2>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveActive(-1)} disabled={activeIndex === 0} className="rounded-lg p-2 text-muted transition hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label="Move question up" title="Move up">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => moveActive(1)} disabled={activeIndex === questions.length - 1} className="rounded-lg p-2 text-muted transition hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label="Move question down" title="Move down">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => duplicateQuestion(active.key)} className="rounded-lg p-2 text-muted transition hover:bg-canvas hover:text-primary" aria-label="Duplicate question" title="Duplicate">
                      <Copy className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setDeleteKey(active.key)} className="rounded-lg p-2 text-muted transition hover:bg-red-50 hover:text-danger" aria-label="Delete question" title="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="mb-2 mt-4 text-xs font-extrabold uppercase tracking-wider text-muted">Question type</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
                  {QUESTION_TYPES.map((t) => {
                    const Icon = TYPE_ICONS[t.value];
                    const selected = active.type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => changeType(active.key, t.value)}
                        aria-pressed={selected}
                        className={cn(
                          'flex items-center gap-2 rounded-2xl border-2 px-3 py-2.5 text-left text-xs font-bold transition',
                          selected ? 'border-primary bg-primary-50 text-primary shadow-soft' : 'border-primary-100/80 bg-white text-ink/75 hover:border-primary-300 hover:bg-canvas',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-primary" /> {metaInfo.description}
                </p>
              </div>

              {/* Question content */}
              <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft sm:p-5">
                <Field label={active.type === 'SLIDE' ? 'Slide content' : active.type === 'WORD_CLOUD' ? 'Prompt (for example: "One word that describes today\'s lesson")' : 'Question'} htmlFor="q-text">
                  <Textarea
                    id="q-text"
                    value={active.text}
                    onChange={(e) => patchQuestion(active.key, { text: e.target.value })}
                    maxLength={1000}
                    rows={active.type === 'SLIDE' ? 5 : 2}
                    placeholder={active.type === 'SLIDE' ? 'Write the information you want to present...' : 'Type your question here...'}
                  />
                </Field>

                {/* Question image */}
                <div className="mt-4">
                  <p className="mb-1.5 text-sm font-semibold">Question image <span className="font-normal text-muted">(optional)</span></p>
                  {active.imageUrl ? (
                    <div className="relative overflow-hidden rounded-2xl border border-primary-100 bg-canvas">
                      <img src={active.imageUrl} alt="Question media" className="mx-auto max-h-56 object-contain" />
                      <div className="absolute right-2 top-2 flex gap-1.5">
                        <button type="button" onClick={() => questionFileRef.current?.click()} className="rounded-xl bg-white/95 p-2 text-ink shadow-soft hover:text-primary" aria-label="Replace image" title="Replace image">
                          <Upload className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => patchQuestion(active.key, { imageUrl: null })} className="rounded-xl bg-white/95 p-2 text-danger shadow-soft hover:bg-red-50" aria-label="Remove image" title="Remove image">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => questionFileRef.current?.click()}
                      disabled={uploading === 'question'}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary-200 bg-canvas/50 px-4 py-5 text-sm font-semibold text-muted transition hover:border-primary hover:bg-primary-50/50 hover:text-primary disabled:opacity-60"
                    >
                      {uploading === 'question' ? <Spinner /> : <ImagePlus className="h-5 w-5" />}
                      {uploading === 'question' ? 'Uploading...' : 'Upload an image (PNG, JPG, GIF, WEBP, SVG · max 8 MB)'}
                    </button>
                  )}
                  <input
                    ref={questionFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      void handleUpload(e.target.files?.[0], 'question');
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Answer options editor */}
              <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold">
                    {active.type === 'QUIZ' ? 'Answer options' : active.type === 'TRUE_FALSE' ? 'Correct answer' : active.type === 'POLL' ? 'Poll options' : active.type === 'PUZZLE' ? 'Items in the correct order' : active.type === 'SHORT_ANSWER' ? 'Accepted answers' : 'How players respond'}
                  </h3>
                  {OPTION_TYPES.includes(active.type) && active.type !== 'TRUE_FALSE' && (
                    <span className="text-xs font-semibold text-muted">{active.options.length}/6</span>
                  )}
                </div>

                {/* QUIZ / POLL */}
                {(active.type === 'QUIZ' || active.type === 'POLL') && (
                  <>
                    <p className="mt-1 text-xs text-muted">
                      {active.type === 'QUIZ' ? 'Click the circle to mark a correct answer. You can mark more than one (multi-select).' : 'No correct answer. Players vote for one option.'}
                    </p>
                    <div className="mt-4 space-y-2.5">
                      {active.options.map((o, i) => {
                        const style = ANSWER_STYLES[i % 4]!;
                        const Shape = [Triangle, Diamond, Circle, Square][i % 4]!;
                        return (
                          <div key={o.key} className="flex items-center gap-2.5">
                            {active.type === 'QUIZ' ? (
                              <button
                                type="button"
                                onClick={() => toggleCorrect(active.key, o.key)}
                                aria-pressed={o.isCorrect}
                                aria-label={`Mark option ${i + 1} as correct`}
                                title={o.isCorrect ? 'Correct answer' : 'Mark as correct'}
                                className={cn(
                                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition',
                                  o.isCorrect ? 'bg-success text-white shadow-soft' : `${style.bg} text-white opacity-70 hover:opacity-100`,
                                )}
                              >
                                {o.isCorrect ? <Check className="h-5 w-5" strokeWidth={3} /> : <Shape className="h-4 w-4" fill="currentColor" />}
                              </button>
                            ) : (
                              <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white', style.bg)}>
                                <Shape className="h-4 w-4" fill="currentColor" />
                              </span>
                            )}
                            <Input
                              value={o.text}
                              onChange={(e) => patchOption(active.key, o.key, { text: e.target.value })}
                              maxLength={300}
                              placeholder={`Option ${i + 1}`}
                              aria-label={`Option ${i + 1} text`}
                              className={cn(o.isCorrect && active.type === 'QUIZ' && 'border-success/50 bg-green-50/40')}
                            />
                            <button
                              type="button"
                              onClick={() => removeOption(active.key, o.key)}
                              disabled={active.options.length <= 2}
                              className="rounded-xl p-2 text-muted transition hover:bg-red-50 hover:text-danger disabled:pointer-events-none disabled:opacity-30"
                              aria-label={`Remove option ${i + 1}`}
                              title={active.options.length <= 2 ? 'At least 2 options are required' : 'Remove option'}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {active.options.length < 6 && (
                      <Button variant="soft" size="sm" className="mt-3" onClick={() => addOption(active.key)}>
                        <Plus className="h-4 w-4" /> Add option
                      </Button>
                    )}
                    {active.type === 'QUIZ' && (
                      <p className="mt-3 rounded-xl bg-primary-50/70 px-3 py-2 text-xs font-medium text-primary">
                        {active.options.filter((o) => o.isCorrect && o.text.trim()).length > 1
                          ? 'Multi-select question: players must select every correct option (and no wrong ones) to score.'
                          : 'Single-answer question: players pick one option.'}
                      </p>
                    )}
                  </>
                )}

                {/* TRUE_FALSE */}
                {active.type === 'TRUE_FALSE' && (
                  <>
                    <p className="mt-1 text-xs text-muted">Choose whether the statement is true or false.</p>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {active.options.map((o, i) => {
                        const style = ANSWER_STYLES[i % 4]!;
                        const Shape = [Triangle, Diamond][i % 2]!;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            onClick={() => toggleCorrect(active.key, o.key)}
                            aria-pressed={o.isCorrect}
                            className={cn(
                              'flex min-h-[74px] items-center justify-center gap-3 rounded-3xl px-4 py-4 text-lg font-extrabold text-white shadow-soft transition active:scale-[0.98]',
                              style.bg,
                              o.isCorrect ? 'ring-4 ring-success ring-offset-2' : 'opacity-60 hover:opacity-90',
                            )}
                          >
                            {o.isCorrect ? <Check className="h-6 w-6" strokeWidth={3} /> : <Shape className="h-5 w-5" fill="currentColor" />}
                            {i === 0 ? 'True' : 'False'}
                            {o.isCorrect && <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-extrabold">Correct</span>}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* PUZZLE */}
                {active.type === 'PUZZLE' && (
                  <>
                    <p className="mt-1 text-xs text-muted">Enter the items in the correct order from top to bottom. Players see them shuffled and must arrange them the same way.</p>
                    <div className="mt-4 space-y-2.5">
                      {active.options.map((o, i) => (
                        <div key={o.key} className="flex items-center gap-2">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-extrabold text-white">{i + 1}</span>
                          <Input value={o.text} onChange={(e) => patchOption(active.key, o.key, { text: e.target.value })} maxLength={300} placeholder={`Item ${i + 1}`} aria-label={`Item ${i + 1} text`} />
                          <button type="button" onClick={() => moveOption(active.key, o.key, -1)} disabled={i === 0} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label={`Move item ${i + 1} up`}>
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => moveOption(active.key, o.key, 1)} disabled={i === active.options.length - 1} className="rounded-lg p-2 text-muted hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label={`Move item ${i + 1} down`}>
                            <ArrowDown className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => removeOption(active.key, o.key)} disabled={active.options.length <= 2} className="rounded-lg p-2 text-muted hover:bg-red-50 hover:text-danger disabled:opacity-30" aria-label={`Remove item ${i + 1}`}>
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    {active.options.length < 6 && (
                      <Button variant="soft" size="sm" className="mt-3" onClick={() => addOption(active.key)}>
                        <Plus className="h-4 w-4" /> Add item
                      </Button>
                    )}
                  </>
                )}

                {/* SHORT_ANSWER */}
                {active.type === 'SHORT_ANSWER' && (
                  <>
                    <p className="mt-1 text-xs text-muted">Players type an answer. Matching ignores capital letters, accents and punctuation. Add every answer you want to accept.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {active.acceptedAnswers.map((a) => (
                        <span key={a} className="inline-flex items-center gap-1.5 rounded-full bg-success/10 py-1.5 pl-3.5 pr-2 text-sm font-bold text-success">
                          {a}
                          <button
                            type="button"
                            onClick={() => patchQuestion(active.key, { acceptedAnswers: active.acceptedAnswers.filter((x) => x !== a) })}
                            className="rounded-full p-0.5 transition hover:bg-success/20"
                            aria-label={`Remove accepted answer ${a}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                      {active.acceptedAnswers.length === 0 && <span className="text-sm italic text-muted">No accepted answers yet.</span>}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Input
                        value={acceptedInput}
                        onChange={(e) => setAcceptedInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addAccepted();
                          }
                        }}
                        maxLength={200}
                        placeholder="Type an accepted answer and press Add"
                        aria-label="New accepted answer"
                      />
                      <Button variant="secondary" onClick={addAccepted} disabled={!acceptedInput.trim()}>
                        <Plus className="h-4 w-4" /> Add
                      </Button>
                    </div>
                  </>
                )}

                {/* Info-only types */}
                {active.type === 'OPEN_ENDED' && (
                  <div className="mt-3 rounded-2xl bg-primary-50/70 px-4 py-4 text-sm leading-relaxed text-ink/80">
                    <MessageSquareText className="mb-2 h-5 w-5 text-primary" />
                    Players type a free-text response up to 500 characters. Responses appear on the host screen and are not graded automatically.
                  </div>
                )}
                {active.type === 'WORD_CLOUD' && (
                  <div className="mt-3 rounded-2xl bg-primary-50/70 px-4 py-4 text-sm leading-relaxed text-ink/80">
                    <Cloud className="mb-2 h-5 w-5 text-primary" />
                    Players submit one word or short phrase (up to 40 characters). The host screen shows a live word cloud where bigger words were submitted more often.
                  </div>
                )}
                {active.type === 'SLIDE' && (
                  <div className="mt-3 rounded-2xl bg-primary-50/70 px-4 py-4 text-sm leading-relaxed text-ink/80">
                    <Presentation className="mb-2 h-5 w-5 text-primary" />
                    This slide shows your text and image on the host screen. Players do not answer. Use the host "Continue" button to move on.
                  </div>
                )}
              </div>

              {/* Timer, points, explanation */}
              <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft sm:p-5">
                <h3 className="text-base font-extrabold">Question settings</h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Time limit" htmlFor="q-time" hint="Players earn more points when they answer faster.">
                    <div className="relative">
                      <Timer className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-primary" />
                      <Select id="q-time" value={active.timeLimit} onChange={(e) => patchQuestion(active.key, { timeLimit: Number(e.target.value) })} className="pl-10">
                        {QUESTION_TIMES.map((t) => (
                          <option key={t} value={t}>{t} seconds</option>
                        ))}
                      </Select>
                    </div>
                  </Field>
                  <Field label="Points" htmlFor="q-points" hint={isGraded(active.type) ? 'Standard: 1000 max. Double: 2000 max.' : 'This question type does not award points.'}>
                    <div className="relative">
                      <Zap className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[#D89E00]" />
                      <Select
                        id="q-points"
                        value={isGraded(active.type) ? active.points : 0}
                        disabled={!isGraded(active.type)}
                        onChange={(e) => patchQuestion(active.key, { points: Number(e.target.value) })}
                        className="pl-10"
                      >
                        {POINT_OPTIONS.map((p) => (
                          <option key={p.value} value={p.value}>{p.label} ({p.hint})</option>
                        ))}
                      </Select>
                    </div>
                  </Field>
                </div>
                <Field label="Explanation (shown after the question ends)" htmlFor="q-expl" className="mt-4">
                  <Textarea id="q-expl" value={active.explanation} onChange={(e) => patchQuestion(active.key, { explanation: e.target.value })} maxLength={1000} rows={2} placeholder="Optional: explain why the answer is correct..." />
                </Field>
              </div>
            </>
          )}
        </main>

        {/* ---------------- RIGHT: preview, metadata, theme, media ---------------- */}
        <aside className="space-y-4 xl:sticky xl:top-[92px] xl:max-h-[calc(100vh-112px)] xl:overflow-y-auto xl:pb-2 xl:pr-1 scrollbar-thin">
          {/* Live preview */}
          <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold"><Eye className="h-4 w-4 text-primary" /> Quiz preview</h2>
              <button type="button" onClick={openPreview} disabled={questions.length === 0} className="text-xs font-bold text-primary hover:underline disabled:opacity-40">
                Full preview
              </button>
            </div>
            {active ? (
              <div className="overflow-hidden rounded-2xl shadow-soft" style={{ background: `linear-gradient(135deg, ${themeFor(meta.theme).from}, ${themeFor(meta.theme).to})` }}>
                <div className="bg-dots p-3.5">
                  <div className="rounded-xl bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-extrabold">{meta.title.trim() || 'Quiz title'}</span>
                      <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-extrabold text-primary">{activeIndex + 1}/{questions.length}</span>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-center text-xs font-extrabold leading-snug">{active.text.trim() || 'Your question will appear here'}</p>
                    {active.imageUrl && <img src={active.imageUrl} alt="" className="mx-auto mt-2 max-h-20 rounded-lg object-contain" />}
                    {active.type === 'QUIZ' || active.type === 'POLL' || active.type === 'TRUE_FALSE' || active.type === 'PUZZLE' ? (
                      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                        {active.options.slice(0, 6).map((o, i) => {
                          const style = ANSWER_STYLES[i % 4]!;
                          const Shape = [Triangle, Diamond, Circle, Square][i % 4]!;
                          return (
                            <div key={o.key} className={cn('flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-white', style.bg)}>
                              <Shape className="h-2.5 w-2.5 shrink-0 opacity-90" fill="currentColor" />
                              <span className="truncate text-[10px] font-bold">{o.text.trim() || `Option ${i + 1}`}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : active.type === 'SHORT_ANSWER' || active.type === 'WORD_CLOUD' || active.type === 'OPEN_ENDED' ? (
                      <div className="mt-2.5 rounded-lg border-2 border-primary-100 bg-canvas px-2.5 py-2 text-center text-[10px] font-semibold text-muted">
                        {active.type === 'WORD_CLOUD' ? 'Type one word...' : active.type === 'SHORT_ANSWER' ? 'Type your answer...' : 'Share your thoughts...'}
                      </div>
                    ) : (
                      <div className="mt-2.5 rounded-lg bg-primary-50 px-2.5 py-2 text-center text-[10px] font-semibold text-primary">Information slide</div>
                    )}
                    <div className="mt-2 flex items-center justify-between text-[9px] font-bold text-muted">
                      <span className="inline-flex items-center gap-1"><Timer className="h-2.5 w-2.5" /> {active.timeLimit}s</span>
                      <span>{isGraded(active.type) ? (active.points === 2000 ? 'Double points' : active.points === 0 ? 'No points' : '1000 pts') : 'Just for fun'}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-canvas px-3 py-6 text-center text-xs text-muted">Add a question to see the preview.</p>
            )}
          </div>

          {/* Metadata */}
          <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
            <h2 className="text-sm font-extrabold">Quiz details</h2>
            <div className="mt-3 space-y-3">
              <Field label="Quiz title" htmlFor="quiz-title" error={meta.title.length > 0 && meta.title.trim().length < 3 ? 'Use at least 3 characters' : undefined}>
                <Input id="quiz-title" value={meta.title} onChange={(e) => patchMeta({ title: e.target.value })} maxLength={120} placeholder="e.g. Space Explorers" />
              </Field>
              <Field label="Description" htmlFor="quiz-desc">
                <Textarea id="quiz-desc" value={meta.description} onChange={(e) => patchMeta({ description: e.target.value })} maxLength={1000} rows={3} placeholder="What is this quiz about?" />
              </Field>
              <Field label="Category" htmlFor="quiz-cat">
                <Select id="quiz-cat" value={meta.category} onChange={(e) => patchMeta({ category: e.target.value })}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <div>
                <p className="mb-1.5 text-sm font-semibold">Visibility</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['PRIVATE', 'PUBLIC'] as Visibility[]).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => patchMeta({ visibility: v })}
                      aria-pressed={meta.visibility === v}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-2.5 text-xs font-bold transition',
                        meta.visibility === v ? 'border-primary bg-primary-50 text-primary' : 'border-primary-100 bg-white text-muted hover:border-primary-300',
                      )}
                    >
                      {v === 'PUBLIC' ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      {v === 'PUBLIC' ? 'Public' : 'Private'}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-muted">Public quizzes appear in Discover after you publish them.</p>
              </div>
              <Field label="Language" htmlFor="quiz-lang">
                <Select id="quiz-lang" value={meta.language} onChange={(e) => patchMeta({ language: e.target.value })}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>

          {/* Cover & media */}
          <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold"><ImagePlus className="h-4 w-4 text-primary" /> Cover image</h2>
            <CoverImage src={meta.coverImage} title={meta.title} theme={meta.theme} className="mt-3 aspect-[16/9] w-full" />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" loading={uploading === 'cover'} onClick={() => coverFileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Upload
              </Button>
              <Button variant="soft" size="sm" onClick={() => patchMeta({ coverImage: null })} disabled={!meta.coverImage}>
                <X className="h-3.5 w-3.5" /> Use theme
              </Button>
            </div>
            <input
              ref={coverFileRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                void handleUpload(e.target.files?.[0], 'cover');
                e.target.value = '';
              }}
            />
            <p className="mb-1.5 mt-4 text-xs font-bold uppercase tracking-wider text-muted">Or pick a preset</p>
            <div className="grid grid-cols-5 gap-2">
              {COVER_PRESETS.map((p) => (
                <button
                  key={p.url}
                  type="button"
                  onClick={() => patchMeta({ coverImage: p.url })}
                  aria-label={`${p.label} cover`}
                  title={p.label}
                  className={cn('overflow-hidden rounded-xl border-2 transition', meta.coverImage === p.url ? 'border-primary ring-2 ring-primary/20' : 'border-transparent hover:border-primary-200')}
                >
                  <img src={p.url} alt="" className="aspect-square w-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div className="rounded-3xl border border-primary-100/70 bg-white p-4 shadow-soft">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold"><Palette className="h-4 w-4 text-primary" /> Theme settings</h2>
            <p className="mt-1 text-xs text-muted">Used for the cover fallback, game screens and previews.</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => patchMeta({ theme: t.key })}
                  aria-pressed={meta.theme === t.key}
                  className={cn('group rounded-2xl border-2 p-1.5 transition', meta.theme === t.key ? 'border-primary' : 'border-transparent hover:border-primary-200')}
                >
                  <span className="block h-10 w-full rounded-xl shadow-inner" style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }} />
                  <span className="mt-1.5 block truncate text-[11px] font-bold text-ink/80">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-dashed border-primary-200 bg-primary-50/40 p-4 text-xs leading-relaxed text-muted">
            <strong className="font-bold text-ink">Tip:</strong> Press Save after each big change. Your quiz is stored on the server as a draft until you publish it.
          </div>
        </aside>
      </div>

      {/* ---------------- Validate errors modal ---------------- */}
      <Modal
        open={!!errors}
        onClose={() => setErrors(null)}
        title="Fix these before publishing"
        description="A quiz needs a few details before players can see it."
        size="md"
        footer={
          <Button onClick={() => setErrors(null)}>Got it</Button>
        }
      >
        <ul className="space-y-2">
          {(errors || []).map((e, i) => (
            <li key={i} className="flex items-start gap-2.5 rounded-2xl bg-red-50/70 px-3.5 py-2.5 text-sm font-medium text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {e}
            </li>
          ))}
        </ul>
      </Modal>

      {/* ---------------- Delete question confirm ---------------- */}
      <ConfirmDialog
        open={!!deleteKey}
        onClose={() => setDeleteKey(null)}
        onConfirm={() => deleteKey && removeQuestion(deleteKey)}
        title="Delete this question?"
        message={deleting?.text.trim() ? `"${deleting.text.trim().slice(0, 80)}${deleting.text.trim().length > 80 ? '...' : ''}" will be removed from the quiz.` : 'This question will be removed from the quiz.'}
        confirmLabel="Delete question"
      />

      {/* ---------------- Full preview modal ---------------- */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Quiz preview"
        description="This is how players see each question. No answers are submitted in preview mode."
        size="lg"
        footer={
          previewQ ? (
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="outline" size="sm" disabled={previewIndex === 0} onClick={() => { setPreviewIndex((i) => Math.max(0, i - 1)); setPreviewReveal(false); }}>
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <span className="text-xs font-bold text-muted">Question {previewIndex + 1} of {questions.length}</span>
              <div className="flex gap-2">
                {previewQ.type !== 'SLIDE' && previewQ.type !== 'OPEN_ENDED' && previewQ.type !== 'WORD_CLOUD' && (
                  <Button variant="secondary" size="sm" onClick={() => setPreviewReveal((v) => !v)}>
                    {previewReveal ? 'Hide answer' : 'Reveal answer'}
                  </Button>
                )}
                <Button size="sm" disabled={previewIndex >= questions.length - 1} onClick={() => { setPreviewIndex((i) => Math.min(questions.length - 1, i + 1)); setPreviewReveal(false); }}>
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {previewQ ? (
          <div className="overflow-hidden rounded-3xl" style={{ background: `linear-gradient(135deg, ${themeFor(meta.theme).from}, ${themeFor(meta.theme).to})` }}>
            <div className="bg-dots p-4 sm:p-6">
              <div className="mb-3 flex items-center justify-between text-white">
                <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold">Question {previewIndex + 1} of {questions.length}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold"><Timer className="h-3.5 w-3.5" /> {previewQ.timeLimit}s</span>
              </div>
              <div className="rounded-3xl bg-white p-5 shadow-pop sm:p-6">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-extrabold text-primary">{questionTypeMeta(previewQ.type).label}</span>
                  {isGraded(previewQ.type) && previewQ.points > 0 ? (
                    <span className="rounded-full bg-[#FCF5E0] px-3 py-1 text-xs font-extrabold text-[#9a7200]">{previewQ.points === 2000 ? 'Double points · 2000' : '1000 pts'}</span>
                  ) : (
                    <span className="rounded-full bg-canvas px-3 py-1 text-xs font-extrabold text-muted">Just for fun</span>
                  )}
                </div>
                <h3 className="text-balance mt-4 whitespace-pre-wrap text-center text-xl font-extrabold leading-snug sm:text-2xl">{previewQ.text.trim() || 'Question text'}</h3>
                {previewQ.imageUrl && <img src={previewQ.imageUrl} alt="" className="mx-auto mt-4 max-h-52 rounded-2xl object-contain" />}

                <AnimatePresence mode="wait">
                  <motion.div key={previewIndex} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                    {(previewQ.type === 'QUIZ' || previewQ.type === 'POLL' || previewQ.type === 'TRUE_FALSE' || previewQ.type === 'PUZZLE') && (
                      <div className={cn('mt-5 grid gap-3', previewQ.options.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
                        {previewQ.options.map((o, i) => {
                          const style = ANSWER_STYLES[i % 4]!;
                          const Shape = [Triangle, Diamond, Circle, Square][i % 4]!;
                          const correct = (previewQ.type === 'QUIZ' || previewQ.type === 'TRUE_FALSE') && o.isCorrect;
                          const isPuzzleFirst = previewQ.type === 'PUZZLE';
                          return (
                            <div
                              key={o.key}
                              className={cn(
                                'flex min-h-[64px] items-center gap-3 rounded-2xl px-4 py-3.5 text-white shadow-soft transition',
                                style.bg,
                                previewReveal && correct && 'ring-4 ring-white ring-offset-2 ring-offset-white',
                                previewReveal && !correct && previewQ.type !== 'POLL' && 'opacity-45',
                              )}
                            >
                              {isPuzzleFirst && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/25 text-xs font-extrabold">{i + 1}</span>}
                              <Shape className="h-5 w-5 shrink-0 opacity-90" fill="currentColor" />
                              <span className="flex-1 text-sm font-extrabold sm:text-base">{o.text.trim() || `Option ${i + 1}`}</span>
                              {previewReveal && correct && <Check className="h-5 w-5 shrink-0" strokeWidth={3} />}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {(previewQ.type === 'SHORT_ANSWER' || previewQ.type === 'WORD_CLOUD' || previewQ.type === 'OPEN_ENDED') && (
                      <div className="mt-5">
                        <div className="rounded-2xl border-2 border-primary-100 bg-canvas px-4 py-4 text-center text-sm font-semibold text-muted">
                          {previewQ.type === 'WORD_CLOUD' ? 'Type one word...' : previewQ.type === 'SHORT_ANSWER' ? 'Type your answer...' : 'Share your thoughts...'}
                        </div>
                        {previewReveal && previewQ.type === 'SHORT_ANSWER' && (
                          <p className="mt-3 rounded-2xl bg-success/10 px-4 py-3 text-center text-sm font-bold text-success">
                            Accepted: {previewQ.acceptedAnswers.join(' / ') || 'none yet'}
                          </p>
                        )}
                      </div>
                    )}
                    {previewQ.type === 'SLIDE' && (
                      <p className="mt-5 rounded-2xl bg-primary-50 px-4 py-4 text-center text-sm font-semibold text-primary">Information slide. No answer needed.</p>
                    )}
                  </motion.div>
                </AnimatePresence>
                {previewReveal && previewQ.explanation.trim() && (
                  <p className="mt-4 rounded-2xl bg-primary-50 px-4 py-3 text-sm leading-relaxed text-ink/80"><strong className="text-primary">Why:</strong> {previewQ.explanation}</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted">No questions to preview.</p>
        )}
      </Modal>
    </div>
  );
}
