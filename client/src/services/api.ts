import type {
  Assignment,
  DashboardData,
  ParticipantState,
  PublicQuestion,
  Quiz,
  QuizInput,
  ReportListRow,
  ReportPayload,
  SessionSummary,
  User,
} from '../types';

const API_BASE = '/api';
const TOKEN_KEY = 'quizora_token';
export const UNAUTHORIZED_EVENT = 'quizora:unauthorized';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* storage unavailable */
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

interface RequestOptions {
  method?: string;
  body?: unknown;
}

async function parseError(res: Response): Promise<ApiError> {
  let message = res.status === 0 ? 'Network error' : `Request failed (${res.status})`;
  let details: unknown;
  try {
    const data = await res.json();
    if (data?.error) message = String(data.error);
    else if (data?.message) message = String(data.message);
    details = data?.details;
  } catch {
    /* not JSON */
  }
  return new ApiError(res.status, message, details);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: options.method || 'GET', headers, body });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && token && !path.startsWith('/auth/login')) {
      tokenStore.clear();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function qs(params: Record<string, string | undefined | null>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.set(k, v);
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ------------------------------------------------------------------ auth
export const authApi = {
  login: (email: string, password: string) => request<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } }),
  register: (data: { name: string; username: string; email: string; password: string }) =>
    request<{ token: string; user: User }>('/auth/register', { method: 'POST', body: data }),
  me: () => request<{ user: User }>('/auth/me'),
  forgotPassword: (email: string) => request<{ message: string }>('/auth/forgot-password', { method: 'POST', body: { email } }),
  updateProfile: (data: Partial<Pick<User, 'name' | 'username' | 'email' | 'avatarUrl' | 'bio' | 'preferences'>>) =>
    request<{ user: User }>('/auth/profile', { method: 'PATCH', body: data }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
};

// ------------------------------------------------------------------ quizzes
export interface DiscoverParams {
  search?: string;
  category?: string;
  sort?: string;
}

export interface LibraryParams extends DiscoverParams {
  visibility?: string;
  status?: string;
}

export const quizApi = {
  discover: (params: DiscoverParams = {}) =>
    request<{ quizzes: Quiz[]; categories: string[] }>(`/quizzes/discover${qs({ search: params.search, category: params.category, sort: params.sort })}`),
  list: (params: LibraryParams = {}) =>
    request<{ quizzes: Quiz[]; categories: string[] }>(
      `/quizzes${qs({ search: params.search, category: params.category, visibility: params.visibility, status: params.status, sort: params.sort })}`,
    ),
  get: (id: string) => request<{ quiz: Quiz; isOwner: boolean }>(`/quizzes/${id}`),
  create: (input: QuizInput) => request<{ quiz: Quiz }>('/quizzes', { method: 'POST', body: input }),
  update: (id: string, input: QuizInput) => request<{ quiz: Quiz }>(`/quizzes/${id}`, { method: 'PUT', body: input }),
  publish: (id: string, published: boolean) => request<{ quiz: Quiz }>(`/quizzes/${id}/publish`, { method: 'POST', body: { published } }),
  duplicate: (id: string) => request<{ quiz: Quiz }>(`/quizzes/${id}/duplicate`, { method: 'POST' }),
  remove: (id: string) => request<{ ok: boolean }>(`/quizzes/${id}`, { method: 'DELETE' }),
};

// ------------------------------------------------------------------ uploads
export const uploadApi = {
  image: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ url: string }>('/uploads', { method: 'POST', body: fd });
  },
};

// ------------------------------------------------------------------ dashboard
export const dashboardApi = {
  get: () => request<DashboardData>('/dashboard'),
};

// ------------------------------------------------------------------ games
export const gameApi = {
  checkPin: (pin: string) => request<{ exists: boolean; message?: string; status?: string; quizTitle?: string; playerCount?: number; started?: boolean }>(`/games/pin/${pin}`),
  sessions: (quizId?: string) => request<{ sessions: SessionSummary[] }>(`/games/sessions${qs({ quizId })}`),
  session: (id: string) => request<{ session: SessionSummary & { players: unknown[]; report: unknown } }>(`/games/sessions/${id}`),
};

// ------------------------------------------------------------------ reports
export const reportApi = {
  list: (params: { quizId?: string; sessionId?: string } = {}) => request<{ reports: ReportListRow[]; quizzes: { id: string; title: string }[] }>(`/reports${qs(params)}`),
  get: (sessionId: string) => request<{ report: ReportListRow; payload: ReportPayload }>(`/reports/${sessionId}`),
  exportCsv: async (params: { quizId?: string; sessionId?: string } = {}) => {
    const token = tokenStore.get();
    const res = await fetch(`${API_BASE}/reports/export.csv${qs(params)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw await parseError(res);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quizora-report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

// ------------------------------------------------------------------ assignments
export interface AssignmentCodeInfo {
  code: string;
  quizTitle: string;
  creatorName: string;
  questionCount: number;
  deadline?: string | null;
  timeLimitSec?: number | null;
  participantCount: number;
  closed: boolean;
  started: boolean;
}

export const assignmentApi = {
  create: (data: { quizId: string; deadline?: string | null; timeLimitSec?: number | null }) => request<{ assignment: Assignment }>('/assignments', { method: 'POST', body: data }),
  list: () => request<{ assignments: Assignment[] }>('/assignments'),
  remove: (id: string) => request<{ ok: boolean }>(`/assignments/${id}`, { method: 'DELETE' }),
  getByCode: (code: string) => request<AssignmentCodeInfo>(`/assignments/code/${encodeURIComponent(code)}`),
  join: (code: string, nickname: string) =>
    request<{ token: string; nickname: string; code: string }>(`/assignments/code/${encodeURIComponent(code)}/join`, { method: 'POST', body: { nickname } }),
  getParticipant: (token: string) => request<ParticipantState>(`/assignments/participant/${token}`),
  submitAnswer: (
    token: string,
    data: { questionId: string; elapsedMs: number; answer: { selectedOptionIds?: string[]; text?: string; order?: string[] } },
  ) =>
    request<{ result: { isCorrect: boolean | null; points: number; maxPoints: number }; completed: boolean; score: number; maxScore: number; currentIndex: number; totalQuestions: number }>(
      `/assignments/participant/${token}/answer`,
      { method: 'POST', body: data },
    ),
  complete: (token: string) => request<{ ok: boolean; score: number; maxScore: number }>(`/assignments/participant/${token}/complete`, { method: 'POST' }),
};

export type { PublicQuestion };
