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

// ---------------------------------------------------------------------------
// Teacher Classrooms, Read-Only Workspace & AI Analytics Types
// ---------------------------------------------------------------------------

export interface TeacherClassroomListItem {
  id: string;
  teacher_id: string;
  name: string;
  invite_code: string;
  students_count?: number;
  problems_count?: number;
  created_at?: string | null;
}

export interface TeacherClassroomsResponse {
  profile: Partial<Profile>;
  classrooms: TeacherClassroomListItem[];
}

export interface ClassroomStudentItem {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

export interface ClassroomProblemItem {
  id: string;
  classroom_id: string | null;
  is_public?: boolean;
  name: string;
  description?: string;
  difficulty: 'easy' | 'medium' | 'hard';
  concept_tags?: string[];
  time_limit_ms?: number;
  memory_limit_mb?: number;
  created_at?: string | null;
}

export interface ClassroomAssignmentProblem {
  id: string;
  name: string;
  difficulty: 'easy' | 'medium' | 'hard';
  is_public?: boolean;
  concept_tags?: string[];
}

export interface ClassroomAssignmentItem {
  id: string;
  classroom_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_overdue: boolean;
  assign_to_all: boolean;
  created_at: string | null;
  problems: ClassroomAssignmentProblem[];
  total_problems?: number;
  target_students_count?: number;
  completed_students_count?: number;
  late_completed_students_count?: number;
}

export interface ClassroomMaterialItem {
  id: string;
  classroom_id: string;
  title: string;
  content_text: string;
  chunks_count?: number;
  created_at: string | null;
}

export interface ClassroomWorkspaceResponse {
  viewer_role: UserRole;
  classroom: TeacherClassroomListItem & {
    students?: ClassroomStudentItem[];
    problems?: ClassroomProblemItem[];
  };
  assignments?: ClassroomAssignmentItem[];
  materials?: ClassroomMaterialItem[];
}

export interface ClassroomAnalyticsKpis {
  students_count: number;
  active_students_count: number;
  problems_count: number;
  total_submissions: number;
  acceptance_rate: number;
  avg_score: number;
  avg_attempts_to_accept: number | null;
  avg_tutor_hints_per_problem: number;
  self_correction_rate: number | null;
  completed_analyses_count: number;
}

export interface WeaknessStat {
  weakness: string;
  occurrences: number;
  affected_students_count: number;
  affected_percentage: number;
}

export interface ErrorDistributionItem {
  status: string;
  label: string;
  count: number;
  percentage: number;
}

export interface ProblemStat {
  id: string;
  name: string;
  difficulty: 'easy' | 'medium' | 'hard';
  is_public?: boolean;
  max_score: number;
  attempted_students_count: number;
  solved_students_count: number;
  pass_rate: number;
  avg_attempts: number;
  avg_duration_sec: number | null;
  top_weaknesses: string[];
}

export interface AssignmentOption {
  id: string;
  title: string;
  due_date: string | null;
  is_overdue: boolean;
  assign_to_all: boolean;
  problems_count: number;
  target_students_count: number;
}

export interface AssignmentAnalyticsStat {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_overdue: boolean;
  assign_to_all: boolean;
  problems_count: number;
  target_students_count: number;
  on_time_count: number;
  late_count: number;
  in_progress_count: number;
  not_started_count: number;
  completed_count: number;
  completion_rate: number;
  avg_score: number;
  total_submissions: number;
  top_weaknesses: string[];
}

export interface StudentAtRisk {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  attempted_count: number;
  solved_count: number;
  avg_score: number;
  low_independence_count: number;
  top_weaknesses: string[];
  reasons: string[];
}

export interface MatrixCell {
  problem_id: string;
  status: 'not_attempted' | 'accepted' | 'partial' | 'failed';
  best_score: number | null;
  max_score: number;
  attempts_count: number;
  latest_submission_id: string | null;
  has_analysis: boolean;
  analysis_status: 'pending' | 'completed' | 'failed' | null;
  submitted_late?: boolean;
}

export interface MatrixRow {
  student: ClassroomStudentItem;
  attempted_count: number;
  solved_count: number;
  avg_score: number | null;
  assignment_status?: 'on_time' | 'late' | 'in_progress' | 'not_started' | null;
  cells: MatrixCell[];
}

export interface ClassroomAnalyticsPayload {
  classroom: {
    id: string;
    name: string;
    invite_code: string;
  };
  scope: 'all' | 'assignment' | 'custom';
  selected_assignment: AssignmentAnalyticsStat | null;
  assignments: AssignmentOption[];
  assignment_stats: AssignmentAnalyticsStat[];
  custom_problems_count: number;
  kpis: ClassroomAnalyticsKpis;
  top_weaknesses: WeaknessStat[];
  error_distribution: ErrorDistributionItem[];
  problem_stats: ProblemStat[];
  students_at_risk: StudentAtRisk[];
  matrix: {
    problems: Array<{
      id: string;
      name: string;
      difficulty: 'easy' | 'medium' | 'hard';
      is_public?: boolean;
      max_score: number;
    }>;
    rows: MatrixRow[];
  };
  teaching_recommendations: {
    priority_weaknesses: WeaknessStat[];
    hardest_problems: ProblemStat[];
    ai_focus_highlights: string[];
  };
}

export interface SubmissionAnalysisPayload {
  submission: {
    id: string;
    problem_id: string;
    student_id: string;
    source_code: string;
    coding_language: string;
    status: string;
    score: number;
    execution_time_ms: number | null;
    memory_used_kb: number | null;
    telemetry: Record<string, unknown>;
    created_at: string;
  };
  problem: {
    id: string;
    name: string;
    difficulty: string;
    concept_tags: string[];
  };
  student: ClassroomStudentItem | null;
  analysis: {
    submission_id: string;
    status: 'pending' | 'completed' | 'failed';
    teacher_summary: string | null;
    weaknesses: string[];
    independence_level: 'high' | 'medium' | 'low' | null;
    self_correction_observed: boolean;
    error_pattern: string | null;
    recommended_focus: string | null;
    created_at: string;
  } | null;
  tutor_session: {
    id: string;
    hints_given_count: number;
    created_at: string;
  } | null;
  tutor_messages: Array<{
    id: string;
    sender: 'student' | 'tutor';
    content: string;
    hint_level: number | null;
    helpful: boolean | null;
    created_at: string;
  }>;
}

export interface StudentReportPayload {
  classroom: {
    id: string;
    name: string;
  };
  student: ClassroomStudentItem & {
    xp_points: number | null;
    current_streak: number | null;
  };
  summary: {
    total_problems: number;
    attempted_problems: number;
    solved_problems: number;
    avg_score: number;
    total_submissions: number;
    total_hints_used: number;
    self_correction_rate: number | null;
  };
  weaknesses: Array<{
    weakness: string;
    occurrences: number;
  }>;
  problem_history: Array<{
    problem_id: string;
    problem_name: string;
    difficulty: string;
    status: 'not_attempted' | 'accepted' | 'partial' | 'failed';
    best_score: number | null;
    max_score: number;
    attempts_count: number;
    latest_submission_id: string | null;
    last_submitted_at: string | null;
  }>;
  recent_analyses: Array<{
    submission_id: string;
    problem_id: string;
    problem_name: string;
    submission_status: string;
    score: number;
    teacher_summary: string | null;
    weaknesses: string[];
    independence_level: 'high' | 'medium' | 'low' | null;
    self_correction_observed: boolean;
    error_pattern: string | null;
    recommended_focus: string | null;
    created_at: string;
  }>;
}
