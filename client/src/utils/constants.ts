import type { QuestionType } from '../types';

export const CATEGORIES = [
  'General',
  'Science',
  'History',
  'Geography',
  'Technology',
  'Arts & Literature',
  'Math',
  'Nature',
  'Pop Culture',
  'Language',
  'Sports',
  'Music',
  'Movies',
];

export const QUESTION_TIMES = [5, 10, 20, 30, 60, 90, 120];

export const POINT_OPTIONS = [
  { value: 1000, label: 'Standard', hint: '1000 pts' },
  { value: 2000, label: 'Double points', hint: '2000 pts' },
  { value: 0, label: 'No points', hint: '0 pts' },
];

export interface QuestionTypeMeta {
  value: QuestionType;
  label: string;
  description: string;
  graded: boolean;
}

export const QUESTION_TYPES: QuestionTypeMeta[] = [
  { value: 'QUIZ', label: 'Quiz', description: 'Multiple choice. Pick the correct answer (one or more).', graded: true },
  { value: 'TRUE_FALSE', label: 'True or False', description: 'Two choices. One is correct.', graded: true },
  { value: 'POLL', label: 'Poll', description: 'Collect opinions. No correct answer.', graded: false },
  { value: 'PUZZLE', label: 'Puzzle', description: 'Players put the items in the correct order.', graded: true },
  { value: 'SHORT_ANSWER', label: 'Short Answer', description: 'Players type a short answer. Accepted answers are checked.', graded: true },
  { value: 'OPEN_ENDED', label: 'Open-ended', description: 'Collect free-text responses. Not scored.', graded: false },
  { value: 'WORD_CLOUD', label: 'Word Cloud', description: 'Collect words and show a live word cloud.', graded: false },
  { value: 'SLIDE', label: 'Slide', description: 'Show information. No answer needed.', graded: false },
];

export function questionTypeMeta(type: QuestionType): QuestionTypeMeta {
  return QUESTION_TYPES.find((t) => t.value === type) || QUESTION_TYPES[0]!;
}

export const ANSWER_STYLES = [
  { key: 'red', bg: 'bg-[#E21B3C]', hover: 'hover:bg-[#c8162f]', text: 'text-white', shape: 'triangle', ring: 'ring-[#E21B3C]' },
  { key: 'blue', bg: 'bg-[#1368CE]', hover: 'hover:bg-[#0f59b3]', text: 'text-white', shape: 'diamond', ring: 'ring-[#1368CE]' },
  { key: 'yellow', bg: 'bg-[#D89E00]', hover: 'hover:bg-[#bd8a00]', text: 'text-white', shape: 'circle', ring: 'ring-[#D89E00]' },
  { key: 'green', bg: 'bg-[#26890C]', hover: 'hover:bg-[#1f720a]', text: 'text-white', shape: 'square', ring: 'ring-[#26890C]' },
] as const;

export const AVATARS = [
  { key: 'fox', emoji: '🦊', label: 'Fox' },
  { key: 'owl', emoji: '🦉', label: 'Owl' },
  { key: 'panda', emoji: '🐼', label: 'Panda' },
  { key: 'cat', emoji: '🐱', label: 'Cat' },
  { key: 'dog', emoji: '🐶', label: 'Dog' },
  { key: 'lion', emoji: '🦁', label: 'Lion' },
  { key: 'koala', emoji: '🐨', label: 'Koala' },
  { key: 'penguin', emoji: '🐧', label: 'Penguin' },
  { key: 'frog', emoji: '🐸', label: 'Frog' },
  { key: 'unicorn', emoji: '🦄', label: 'Unicorn' },
  { key: 'robot', emoji: '🤖', label: 'Robot' },
  { key: 'tiger', emoji: '🐯', label: 'Tiger' },
];

export function avatarEmoji(key?: string | null): string {
  return AVATARS.find((a) => a.key === key)?.emoji || '🦊';
}

export const THEMES = [
  { key: 'purple', label: 'Purple Pop', from: '#6C2BD9', to: '#8854E9', accent: '#F2ECFE' },
  { key: 'ocean', label: 'Ocean Blue', from: '#1368CE', to: '#3B9DF5', accent: '#E8F2FD' },
  { key: 'sunset', label: 'Sunset', from: '#E21B3C', to: '#FF7A45', accent: '#FDECEF' },
  { key: 'forest', label: 'Forest', from: '#26890C', to: '#5CC23A', accent: '#EAF6E6' },
  { key: 'midnight', label: 'Midnight', from: '#242038', to: '#4A4270', accent: '#ECEBF2' },
  { key: 'candy', label: 'Candy', from: '#D89E00', to: '#F5C542', accent: '#FCF5E0' },
];

export function themeFor(key?: string | null) {
  return THEMES.find((t) => t.key === key) || THEMES[0]!;
}

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ar', label: 'Arabic' },
];

export const SORT_OPTIONS = [
  { value: 'updated', label: 'Last modified' },
  { value: 'created', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title', label: 'Title (A-Z)' },
];

export const PIN_KEY = 'quizora_player';
