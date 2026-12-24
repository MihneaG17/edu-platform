export type UserRole = 'student' | 'teacher' | 'admin';
export type CodingLanguage = 'cpp' | 'python';

export interface Profile {
  id: string;
  email: string;
  role: UserRole;
  first_name: string | null;
  last_name: string | null;
  bio?: string | null;
  school?: string | null;
  grade_level?: string | null;
  preferred_language: CodingLanguage | string | null;
  github_url?: string | null;
  xp_points: number;
  current_streak: number;
  last_active_date: string | null;
  created_at?: string | null;
}

export interface ProfileStats {
  classrooms_count: number;
  problems_created_count: number;
  solved_problems_count: number;
  total_submissions_count: number;
}

export interface MeResponse {
  profile: Profile;
  stats: ProfileStats;
}

export interface UpdateProfilePayload {
  first_name: string;
  last_name: string;
  bio?: string | null;
  school?: string | null;
  grade_level?: string | null;
  preferred_language?: CodingLanguage;
  github_url?: string | null;
}

export interface FormattedWeakness {
  tag: string;
  label: string;
}

export interface ActiveWeakness extends FormattedWeakness {
  occurrences: number;
  last_seen_at: string | null;
}

export type QuizProgressStatus = 'not_started' | 'in_progress' | 'completed';
export type QuizSourceType = 'ai_weaknesses' | 'classroom_concepts' | 'catalog_fallback';
export type QuizQuestionType = 'multiple_choice' | 'code_trace' | 'find_bug';

export interface QuizSummary {
  id: string;
  quiz_date: string;
  status: QuizProgressStatus;
  coding_language: CodingLanguage;
  source_type: QuizSourceType;
  target_weaknesses: FormattedWeakness[];
  score: number;
  total_questions: number;
  answered_count: number;
  xp_awarded: number;
  completed_at: string | null;
}

export interface QuizQuestionItem {
  id: string;
  quiz_id: string;
  order_index: number;
  concept_tag: string;
  question_type: QuizQuestionType;
  question_text: string;
  code_snippet: string | null;
  options: string[];
  student_answer_index: number | null;
  answered_at: string | null;
  is_answered: boolean;
  correct_index?: number;
  explanation?: string;
  is_correct?: boolean;
}

export interface ActivityCalendarDay {
  date: string;
  completed: boolean;
  score: number | null;
  total_questions: number | null;
}

export interface MobileProfileSummaryResponse {
  profile: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string;
    school: string | null;
    grade_level: string | null;
    preferred_language: CodingLanguage;
    xp_points: number;
    current_streak: number;
    last_active_date: string | null;
  };
  stats: {
    solved_problems_count: number;
    completed_quizzes_count: number;
    pending_assignments_count: number;
  };
  today_quiz: QuizSummary | null;
  active_weaknesses: ActiveWeakness[];
  last_7_days: ActivityCalendarDay[];
}

export interface DailyQuizResponse {
  quiz: QuizSummary;
  questions: QuizQuestionItem[];
}

export interface GamificationAward {
  xp_awarded: number;
  total_xp: number;
  current_streak: number;
  already_awarded: boolean;
}

export interface SubmitAnswerResponse {
  question: QuizQuestionItem;
  is_correct: boolean;
  correct_index: number;
  explanation: string;
  score: number;
  answered_count: number;
  total_questions: number;
  quiz_completed: boolean;
  gamification: GamificationAward | null;
}

export type ConceptMasteryStatus = 'remediated' | 'in_progress' | 'needs_work';

export interface ConceptMasteryItem {
  tag: string;
  label: string;
  answered: number;
  correct: number;
  accuracy_pct: number;
  status: ConceptMasteryStatus;
}

export interface QuizHistoryResponse {
  summary: {
    total_completed_quizzes: number;
    total_answered_questions: number;
    overall_accuracy_pct: number;
    current_streak: number;
    total_xp: number;
  };
  streak_calendar: ActivityCalendarDay[];
  concept_mastery: ConceptMasteryItem[];
  quizzes: QuizSummary[];
}

export interface AssignmentNotificationItem {
  id: string;
  type: string;
  classroom_id: string;
  classroom_name: string;
  title: string;
  due_date: string | null;
  is_overdue: boolean;
  created_at: string | null;
  total_problems: number;
  solved_count: number;
  is_completed: boolean;
}

export interface NotificationsResponse {
  unread_count: number;
  notifications: AssignmentNotificationItem[];
}
