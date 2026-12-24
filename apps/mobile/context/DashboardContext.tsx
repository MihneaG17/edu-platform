import { useAuth } from '@/context/AuthContext';
import {
  fetchMobileProfileSummary,
  fetchNotifications,
  fetchQuizHistory,
} from '@/lib/api';
import type {
  AssignmentNotificationItem,
  GamificationAward,
  MobileProfileSummaryResponse,
  QuizHistoryResponse,
  QuizSummary,
} from '@/lib/types';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

interface DashboardContextValue {
  summary: MobileProfileSummaryResponse | null;
  assignments: AssignmentNotificationItem[];
  history: QuizHistoryResponse | null;
  summaryLoading: boolean;
  historyLoading: boolean;
  summaryError: string | null;
  historyError: string | null;
  refreshSummary: (options?: { silent?: boolean | 'auto' }) => Promise<void>;
  refreshHistory: (options?: { silent?: boolean | 'auto' }) => Promise<void>;
  syncQuizState: (
    updatedQuiz: QuizSummary,
    gamification?: GamificationAward | null
  ) => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: ReactNode }) {
  const { session, profile, patchProfile } = useAuth();
  const isStudent = Boolean(session && profile && profile.role !== 'teacher');
  const activeUserId = profile?.id ?? null;

  const [summary, setSummary] = useState<MobileProfileSummaryResponse | null>(null);
  const [assignments, setAssignments] = useState<AssignmentNotificationItem[]>([]);
  const [history, setHistory] = useState<QuizHistoryResponse | null>(null);

  const [summaryLoading, setSummaryLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const lastUserIdRef = useRef<string | null>(null);
  const hasSummaryRef = useRef(false);
  const hasHistoryRef = useRef(false);

  // Reset cached dashboard state on logout or user switch
  useEffect(() => {
    if (!isStudent || lastUserIdRef.current !== activeUserId) {
      setSummary(null);
      setAssignments([]);
      setHistory(null);
      setSummaryError(null);
      setHistoryError(null);
      hasSummaryRef.current = false;
      hasHistoryRef.current = false;
      lastUserIdRef.current = isStudent ? activeUserId : null;
    }
  }, [isStudent, activeUserId]);

  const refreshSummary = useCallback(
    async (options: { silent?: boolean | 'auto' } = {}) => {
      if (!isStudent) return;

      const isSilent =
        options.silent === 'auto'
          ? hasSummaryRef.current
          : Boolean(options.silent);

      if (!isSilent) {
        setSummaryLoading(true);
      }
      setSummaryError(null);

      try {
        const [summaryData, notifData] = await Promise.all([
          fetchMobileProfileSummary(),
          fetchNotifications().catch(() => ({ unread_count: 0, notifications: [] })),
        ]);

        hasSummaryRef.current = true;
        setSummary(summaryData);
        setAssignments(
          notifData.notifications.filter((item) => !item.is_completed).slice(0, 3)
        );
        patchProfile({
          xp_points: summaryData.profile.xp_points,
          current_streak: summaryData.profile.current_streak,
          last_active_date: summaryData.profile.last_active_date,
          preferred_language: summaryData.profile.preferred_language,
        });
      } catch (err) {
        if (!isSilent) {
          setSummaryError(
            err instanceof Error
              ? err.message
              : 'Nu am putut încărca datele. Verifică conexiunea.'
          );
        }
      } finally {
        if (!isSilent) {
          setSummaryLoading(false);
        }
      }
    },
    [isStudent, patchProfile]
  );

  const refreshHistory = useCallback(
    async (options: { silent?: boolean | 'auto' } = {}) => {
      if (!isStudent) return;

      const isSilent =
        options.silent === 'auto'
          ? hasHistoryRef.current
          : Boolean(options.silent);

      if (!isSilent) {
        setHistoryLoading(true);
      }
      setHistoryError(null);

      try {
        const res = await fetchQuizHistory();
        hasHistoryRef.current = true;
        setHistory(res);
      } catch (err) {
        if (!isSilent) {
          setHistoryError(
            err instanceof Error
              ? err.message
              : 'Nu am putut încărca istoricul de progres.'
          );
        }
      } finally {
        if (!isSilent) {
          setHistoryLoading(false);
        }
      }
    },
    [isStudent]
  );

  /**
   * Optimistically synchronize an active/completed DailyQuiz straight into shared
   * Home & Progress state so navigating back shows the exact updated status with 0ms lag.
   */
  const syncQuizState = useCallback(
    (updatedQuiz: QuizSummary, gamification?: GamificationAward | null) => {
      if (gamification) {
        patchProfile({
          xp_points: gamification.total_xp,
          current_streak: gamification.current_streak,
          last_active_date: updatedQuiz.quiz_date,
        });
      }

      setSummary((prev) => {
        if (!prev) return prev;

        const isTodayMatch =
          !prev.today_quiz ||
          prev.today_quiz.id === updatedQuiz.id ||
          prev.today_quiz.quiz_date === updatedQuiz.quiz_date ||
          prev.last_7_days[prev.last_7_days.length - 1]?.date ===
            updatedQuiz.quiz_date;

        if (!isTodayMatch) {
          return prev;
        }

        const wasAlreadyCompleted = prev.today_quiz?.status === 'completed';
        const isNowCompleted = updatedQuiz.status === 'completed';

        const nextLast7Days = isNowCompleted
          ? prev.last_7_days.map((day) =>
              day.date === updatedQuiz.quiz_date
                ? {
                    ...day,
                    completed: true,
                    score: updatedQuiz.score,
                    total_questions: updatedQuiz.total_questions,
                  }
                : day
            )
          : prev.last_7_days;

        return {
          ...prev,
          profile: gamification
            ? {
                ...prev.profile,
                xp_points: gamification.total_xp,
                current_streak: gamification.current_streak,
                last_active_date: updatedQuiz.quiz_date,
              }
            : prev.profile,
          stats:
            isNowCompleted && !wasAlreadyCompleted
              ? {
                  ...prev.stats,
                  completed_quizzes_count:
                    prev.stats.completed_quizzes_count + 1,
                }
              : prev.stats,
          today_quiz: updatedQuiz,
          last_7_days: nextLast7Days,
        };
      });

      setHistory((prev) => {
        if (!prev) return prev;

        const exists = prev.quizzes.some((q) => q.id === updatedQuiz.id);
        const nextQuizzes = exists
          ? prev.quizzes.map((q) => (q.id === updatedQuiz.id ? updatedQuiz : q))
          : [updatedQuiz, ...prev.quizzes];

        const isNowCompleted = updatedQuiz.status === 'completed';
        const nextCalendar = isNowCompleted
          ? prev.streak_calendar.map((day) =>
              day.date === updatedQuiz.quiz_date
                ? {
                    ...day,
                    completed: true,
                    score: updatedQuiz.score,
                    total_questions: updatedQuiz.total_questions,
                  }
                : day
            )
          : prev.streak_calendar;

        return {
          ...prev,
          summary: gamification
            ? {
                ...prev.summary,
                current_streak: gamification.current_streak,
                total_xp: gamification.total_xp,
              }
            : prev.summary,
          streak_calendar: nextCalendar,
          quizzes: nextQuizzes,
        };
      });
    },
    [patchProfile]
  );

  // Silently re-sync whenever the app returns to foreground (e.g. after solving on web)
  useEffect(() => {
    if (!isStudent) return;

    let lastState: string = AppState.currentState ?? 'active';
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (
        (lastState === 'inactive' || lastState === 'background') &&
        nextState === 'active'
      ) {
        void refreshSummary({ silent: true });
        void refreshHistory({ silent: true });
      }
      lastState = nextState ?? 'active';
    });

    return () => {
      subscription.remove();
    };
  }, [isStudent, refreshSummary, refreshHistory]);

  const value = useMemo<DashboardContextValue>(
    () => ({
      summary,
      assignments,
      history,
      summaryLoading,
      historyLoading,
      summaryError,
      historyError,
      refreshSummary,
      refreshHistory,
      syncQuizState,
    }),
    [
      summary,
      assignments,
      history,
      summaryLoading,
      historyLoading,
      summaryError,
      historyError,
      refreshSummary,
      refreshHistory,
      syncQuizState,
    ]
  );

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error('useDashboard trebuie folosit în interiorul <DashboardProvider>.');
  }
  return ctx;
}
