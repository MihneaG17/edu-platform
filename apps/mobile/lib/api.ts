import { ENV } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import type {
  ClassroomAnalyticsPayload,
  ClassroomWorkspaceResponse,
  DailyQuizResponse,
  MeResponse,
  MobileProfileSummaryResponse,
  NotificationsResponse,
  Profile,
  QuizHistoryResponse,
  StudentReportPayload,
  SubmissionAnalysisPayload,
  SubmitAnswerResponse,
  TeacherClassroomListItem,
  TeacherClassroomsResponse,
  UpdateProfilePayload,
} from '@/lib/types';

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

interface ApiFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
  retryOnUnauthorized?: boolean;
}

async function getAccessToken(forceRefresh = false): Promise<string | null> {
  if (forceRefresh) {
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session?.access_token) {
      return null;
    }
    return data.session.access_token;
  }

  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function extractErrorMessage(status: number, data: unknown): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const msg = (data as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg.trim();
    }
  }

  if (status === 401) {
    return 'Sesiunea a expirat. Te rugăm să te autentifici din nou.';
  }
  if (status === 403) {
    return 'Nu ai permisiunea să accesezi această resursă.';
  }
  if (status === 404) {
    return 'Resursa solicitată nu a fost găsită.';
  }
  if (status === 429) {
    return 'Prea multe cereri într-un timp scurt. Încearcă din nou peste câteva secunde.';
  }
  if (status >= 500) {
    return 'Serverul a întâmpinat o eroare temporară. Încearcă din nou.';
  }

  return `Cererea a eșuat (HTTP ${status}).`;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    timeoutMs = 15000,
    retryOnUnauthorized = true,
  } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${ENV.apiUrl}${normalizedPath}`;

  const execute = async (token: string | null): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      return await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiError(
          0,
          'Conexiunea cu serverul a expirat (timeout). Verifică dacă API-ul Laravel este pornit.'
        );
      }
      throw new ApiError(
        0,
        'Nu s-a putut contacta serverul EduCode AI. Verifică Wi-Fi-ul și adresa EXPO_PUBLIC_API_URL.'
      );
    } finally {
      clearTimeout(timer);
    }
  };

  let token = await getAccessToken(false);
  let response = await execute(token);

  // Automatic single token refresh + retry on 401
  if (response.status === 401 && retryOnUnauthorized) {
    const refreshedToken = await getAccessToken(true);
    if (refreshedToken) {
      token = refreshedToken;
      response = await execute(token);
    }
  }

  let parsedBody: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    parsedBody = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
    parsedBody = text ? { message: text } : null;
  }

  if (response.status === 401) {
    // Session is no longer valid — sign out cleanly so AuthGate redirects to Login
    await supabase.auth.signOut().catch(() => undefined);
    throw new ApiError(401, extractErrorMessage(401, parsedBody), parsedBody);
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      extractErrorMessage(response.status, parsedBody),
      parsedBody
    );
  }

  return parsedBody as T;
}

// ---------------------------------------------------------------------------
// Typed API Endpoints
// ---------------------------------------------------------------------------

export function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/api/me');
}

export function updateMe(payload: UpdateProfilePayload): Promise<{ profile: Profile }> {
  return apiFetch<{ profile: Profile }>('/api/me', {
    method: 'PATCH',
    body: payload,
  });
}

export function fetchMobileProfileSummary(): Promise<MobileProfileSummaryResponse> {
  return apiFetch<MobileProfileSummaryResponse>('/api/mobile/profile-summary');
}

export function fetchDailyQuiz(): Promise<DailyQuizResponse> {
  return apiFetch<DailyQuizResponse>('/api/mobile/daily-quiz', {
    timeoutMs: 60000, // First generation of the day calls Gemini/OpenAI
  });
}

export function submitQuizAnswer(
  quizId: string,
  questionId: string,
  answerIndex: number
): Promise<SubmitAnswerResponse> {
  return apiFetch<SubmitAnswerResponse>(`/api/mobile/daily-quiz/${quizId}/answer`, {
    method: 'POST',
    body: {
      question_id: questionId,
      answer_index: answerIndex,
    },
  });
}

export function fetchQuizHistory(): Promise<QuizHistoryResponse> {
  return apiFetch<QuizHistoryResponse>('/api/mobile/quizzes/history');
}

export function fetchQuizReview(quizId: string): Promise<DailyQuizResponse> {
  return apiFetch<DailyQuizResponse>(`/api/mobile/quizzes/${quizId}`);
}

export function fetchNotifications(): Promise<NotificationsResponse> {
  return apiFetch<NotificationsResponse>('/api/notifications');
}

// ---------------------------------------------------------------------------
// Teacher Endpoints (Classrooms + Read-Only Workspace + AI Analytics)
// ---------------------------------------------------------------------------

export function fetchTeacherClassrooms(): Promise<TeacherClassroomsResponse> {
  return apiFetch<TeacherClassroomsResponse>('/api/classrooms');
}

export function createTeacherClassroom(
  name: string
): Promise<{ classroom: TeacherClassroomListItem }> {
  return apiFetch<{ classroom: TeacherClassroomListItem }>('/api/classrooms', {
    method: 'POST',
    body: { name },
  });
}

export function fetchClassroomWorkspace(
  classroomId: string
): Promise<ClassroomWorkspaceResponse> {
  return apiFetch<ClassroomWorkspaceResponse>(
    `/api/classrooms/${classroomId}?include_workspace=1`
  );
}

export function fetchClassroomAnalytics(
  classroomId: string,
  filter?: { assignmentId?: string; scope?: 'all' | 'custom' }
): Promise<ClassroomAnalyticsPayload> {
  const params = new URLSearchParams();
  if (filter?.assignmentId) {
    params.set('assignment_id', filter.assignmentId);
  } else if (filter?.scope === 'custom') {
    params.set('scope', 'custom');
  }
  const qs = params.toString();
  return apiFetch<ClassroomAnalyticsPayload>(
    `/api/classrooms/${classroomId}/analytics${qs ? `?${qs}` : ''}`
  );
}

export function fetchStudentReport(
  classroomId: string,
  studentId: string
): Promise<StudentReportPayload> {
  return apiFetch<StudentReportPayload>(
    `/api/classrooms/${classroomId}/students/${studentId}/report`
  );
}

export function fetchSubmissionAnalysis(
  submissionId: string
): Promise<SubmissionAnalysisPayload> {
  return apiFetch<SubmissionAnalysisPayload>(
    `/api/submissions/${submissionId}/analysis`
  );
}
