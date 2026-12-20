<?php

namespace App\Http\Controllers;

use App\Models\AiSessionAnalysis;
use App\Models\Assignment;
use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Models\TutorSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class AnalyticsController extends Controller
{
    private const STATUS_LABELS = [
        'accepted' => 'Accepted',
        'wrong_answer' => 'Wrong Answer',
        'compilation_error' => 'Compilation Error',
        'time_limit_exceeded' => 'Time Limit Exceeded',
        'runtime_error' => 'Runtime Error',
    ];

    public function classroomAnalytics(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()
            ->with([
                'students:id,first_name,last_name,email',
                'problems' => fn ($query) => $query
                    ->withSum('testCases as max_score', 'points_weight')
                    ->orderBy('created_at'),
            ])
            ->find($id);

        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la analizele acestei clase.'], 403);
        }

        /** @var Collection<int, Profile> $allEnrolledStudents */
        $allEnrolledStudents = $classroom->students
            ->sortBy(fn (Profile $s) => mb_strtolower(trim(($s->last_name ?? '') . ' ' . ($s->first_name ?? '') . ' ' . ($s->email ?? ''))))
            ->values();

        $enrolledStudentIdLookup = array_flip($allEnrolledStudents->pluck('id')->all());

        /** @var Collection<int, Assignment> $classroomAssignments */
        $classroomAssignments = Assignment::query()
            ->with([
                'problems' => fn ($query) => $query
                    ->withSum('testCases as max_score', 'points_weight'),
                'assignedStudents:id',
            ])
            ->where('classroom_id', $classroom->id)
            ->orderByRaw('due_date IS NULL, due_date ASC')
            ->orderByDesc('created_at')
            ->get();

        // Parse optional scope / assignment_id query filter
        $requestedAssignmentId = trim((string) $request->query('assignment_id', ''));
        $requestedScope = trim((string) $request->query('scope', ''));
        /** @var Assignment|null $selectedAssignment */
        $selectedAssignment = null;

        if ($requestedAssignmentId !== '') {
            $selectedAssignment = $classroomAssignments->firstWhere('id', $requestedAssignmentId);
            if (! $selectedAssignment) {
                return response()->json(['message' => 'Tema selectată nu aparține acestei clase.'], 404);
            }
            $scope = 'assignment';
        } elseif ($requestedScope === 'custom') {
            $scope = 'custom';
        } else {
            $scope = 'all';
        }

        // Collect the full union of classroom custom problems + all problems used in assignments
        [$allProblemsById, $allProblemMinCreatedAt] = $this->collectUnifiedProblems(
            $classroom->problems,
            $classroomAssignments
        );

        // Fetch all submissions for the classroom's students across all relevant problems (single query)
        $allEnrolledStudentIds = $allEnrolledStudents->pluck('id')->all();
        $allRelevantProblemIds = array_keys($allProblemsById);

        /** @var Collection<int, Submission> $allClassroomSubmissions */
        $allClassroomSubmissions = collect();
        /** @var Collection<int, TutorSession> $allClassroomTutorSessions */
        $allClassroomTutorSessions = collect();

        if (count($allEnrolledStudentIds) > 0 && count($allRelevantProblemIds) > 0) {
            $allClassroomSubmissions = Submission::query()
                ->with('analysis')
                ->whereIn('problem_id', $allRelevantProblemIds)
                ->whereIn('student_id', $allEnrolledStudentIds)
                ->orderBy('created_at')
                ->get([
                    'id',
                    'problem_id',
                    'student_id',
                    'coding_language',
                    'status',
                    'score',
                    'execution_time_ms',
                    'telemetry',
                    'created_at',
                ]);

            $allClassroomTutorSessions = TutorSession::query()
                ->whereIn('problem_id', $allRelevantProblemIds)
                ->whereIn('student_id', $allEnrolledStudentIds)
                ->get(['id', 'problem_id', 'student_id', 'hints_given_count', 'created_at']);
        }

        // Map problem max scores across all relevant problems
        /** @var array<string, int> $allProblemMaxScores */
        $allProblemMaxScores = [];
        foreach ($allProblemsById as $pid => $problem) {
            $rawMax = (int) ($problem->getAttribute('max_score') ?? 0);
            $allProblemMaxScores[$pid] = $rawMax > 0 ? $rawMax : 100;
        }

        // Build per-assignment overview stats + dropdown options
        $assignmentsList = [];
        $assignmentStats = [];
        /** @var array<string, array<string, mixed>> $assignmentStatsById */
        $assignmentStatsById = [];

        foreach ($classroomAssignments as $assignment) {
            $targetStudentIds = $this->resolveAssignmentTargetStudentIds(
                $assignment,
                $allEnrolledStudentIds,
                $enrolledStudentIdLookup
            );
            $aStat = $this->computeSingleAssignmentStats(
                assignment: $assignment,
                targetStudentIds: $targetStudentIds,
                allSubmissions: $allClassroomSubmissions,
                problemMaxScores: $allProblemMaxScores
            );

            $assignmentStats[] = $aStat;
            $assignmentStatsById[$assignment->id] = $aStat;

            $assignmentsList[] = [
                'id' => $assignment->id,
                'title' => $assignment->title,
                'due_date' => $assignment->due_date?->toIso8601String(),
                'is_overdue' => $assignment->due_date !== null && $assignment->due_date->isPast(),
                'assign_to_all' => (bool) ($assignment->assign_to_all ?? true),
                'problems_count' => $assignment->problems->count(),
                'target_students_count' => count($targetStudentIds),
            ];
        }

        // Resolve scoped students, problems, and per-problem minimum submission date
        /** @var Collection<int, Profile> $students */
        /** @var Collection<int, Problem> $problems */
        /** @var array<string, Carbon|null> $scopedMinCreatedAt */
        $scopedMinCreatedAt = [];
        /** @var Carbon|null $activeDueDate */
        $activeDueDate = null;

        if ($scope === 'assignment' && $selectedAssignment !== null) {
            $targetIds = $this->resolveAssignmentTargetStudentIds(
                $selectedAssignment,
                $allEnrolledStudentIds,
                $enrolledStudentIdLookup
            );
            $targetLookup = array_flip($targetIds);
            $students = $allEnrolledStudents
                ->filter(fn (Profile $s) => isset($targetLookup[$s->id]))
                ->values();
            $problems = $selectedAssignment->problems->values();
            $activeDueDate = $selectedAssignment->due_date;

            foreach ($problems as $p) {
                $scopedMinCreatedAt[$p->id] = $selectedAssignment->created_at;
            }
        } elseif ($scope === 'custom') {
            $students = $allEnrolledStudents;
            $problems = $classroom->problems->values();
            foreach ($problems as $p) {
                $scopedMinCreatedAt[$p->id] = null;
            }
        } else {
            $students = $allEnrolledStudents;
            $problems = collect(array_values($allProblemsById));
            $scopedMinCreatedAt = $allProblemMinCreatedAt;
        }

        $studentIds = $students->pluck('id')->all();
        $problemIds = $problems->pluck('id')->all();
        $studentsCount = count($studentIds);
        $problemsCount = count($problemIds);

        $scopedStudentLookup = array_flip($studentIds);
        $scopedProblemLookup = array_flip($problemIds);

        // Filter submissions & tutor sessions for the active scope
        /** @var Collection<int, Submission> $submissions */
        $submissions = $allClassroomSubmissions
            ->filter(function (Submission $sub) use ($scopedStudentLookup, $scopedProblemLookup, $scopedMinCreatedAt): bool {
                if (! isset($scopedStudentLookup[$sub->student_id]) || ! isset($scopedProblemLookup[$sub->problem_id])) {
                    return false;
                }
                $minAt = $scopedMinCreatedAt[$sub->problem_id] ?? null;
                if ($minAt !== null && ($sub->created_at === null || $sub->created_at->lt($minAt))) {
                    return false;
                }

                return true;
            })
            ->values();

        /** @var Collection<int, TutorSession> $tutorSessions */
        $tutorSessions = $allClassroomTutorSessions
            ->filter(function (TutorSession $ts) use ($scopedStudentLookup, $scopedProblemLookup, $scopedMinCreatedAt): bool {
                if (! isset($scopedStudentLookup[$ts->student_id]) || ! isset($scopedProblemLookup[$ts->problem_id])) {
                    return false;
                }
                $minAt = $scopedMinCreatedAt[$ts->problem_id] ?? null;
                if ($minAt !== null && ($ts->created_at === null || $ts->created_at->lt($minAt))) {
                    return false;
                }

                return true;
            })
            ->values();

        // Group submissions by [student_id][problem_id]
        /** @var array<string, array<string, array<int, Submission>>> $byStudentProblem */
        $byStudentProblem = [];
        /** @var array<string, int> $statusCounts */
        $statusCounts = [
            'accepted' => 0,
            'wrong_answer' => 0,
            'compilation_error' => 0,
            'time_limit_exceeded' => 0,
            'runtime_error' => 0,
        ];
        /** @var array<string, bool> $activeStudentLookup */
        $activeStudentLookup = [];

        $completedAnalysesCount = 0;
        $selfCorrectionCount = 0;
        /** @var array<int, string> $recentFocusHighlights */
        $recentFocusHighlights = [];

        foreach ($submissions as $sub) {
            $activeStudentLookup[$sub->student_id] = true;
            $byStudentProblem[$sub->student_id][$sub->problem_id][] = $sub;

            $status = (string) $sub->status;
            $statusCounts[$status] = ($statusCounts[$status] ?? 0) + 1;

            /** @var AiSessionAnalysis|null $analysis */
            $analysis = $sub->analysis;
            if ($analysis && $analysis->status === 'completed') {
                $completedAnalysesCount++;
                if ($analysis->self_correction_observed) {
                    $selfCorrectionCount++;
                }
                if (is_string($analysis->recommended_focus) && trim($analysis->recommended_focus) !== '') {
                    $recentFocusHighlights[] = trim($analysis->recommended_focus);
                }
            }
        }

        // Compute top_weaknesses (native PostgreSQL UNNEST scoped to exact filtered submission IDs; PHP fallback on SQLite)
        $topWeaknesses = $this->aggregateClassroomWeaknesses(
            $submissions,
            $studentsCount
        );

        // Compute error distribution
        $totalSubmissions = $submissions->count();
        $errorDistribution = [];
        foreach ($statusCounts as $status => $count) {
            if ($count === 0 && ! array_key_exists($status, self::STATUS_LABELS)) {
                continue;
            }
            $errorDistribution[] = [
                'status' => $status,
                'label' => self::STATUS_LABELS[$status] ?? ucfirst(str_replace('_', ' ', $status)),
                'count' => $count,
                'percentage' => $totalSubmissions > 0 ? round(($count / $totalSubmissions) * 100, 1) : 0.0,
            ];
        }

        // Compute matrix rows, student metrics, and KPI accumulators
        [
            $matrixRows,
            $studentsAtRisk,
            $solvedPairsCount,
            $attemptedPairsCount,
            $pairScorePercentages,
            $attemptsToAcceptList,
        ] = $this->buildMatrixAndRiskData(
            students: $students,
            problems: $problems,
            byStudentProblem: $byStudentProblem,
            allProblemMaxScores: $allProblemMaxScores,
            scope: $scope,
            activeDueDate: $activeDueDate
        );

        // Compute per-problem statistics
        $problemStats = $this->buildProblemStats(
            problems: $problems,
            students: $students,
            byStudentProblem: $byStudentProblem,
            allProblemMaxScores: $allProblemMaxScores
        );

        // Compute KPIs
        $totalPairs = $studentsCount * $problemsCount;
        $totalHints = (int) $tutorSessions->sum('hints_given_count');

        $kpis = [
            'students_count' => $studentsCount,
            'active_students_count' => count($activeStudentLookup),
            'problems_count' => $problemsCount,
            'total_submissions' => $totalSubmissions,
            'acceptance_rate' => $totalPairs > 0
                ? round(($solvedPairsCount / $totalPairs) * 100, 1)
                : 0.0,
            'avg_score' => count($pairScorePercentages) > 0
                ? round(array_sum($pairScorePercentages) / count($pairScorePercentages), 1)
                : 0.0,
            'avg_attempts_to_accept' => count($attemptsToAcceptList) > 0
                ? round(array_sum($attemptsToAcceptList) / count($attemptsToAcceptList), 1)
                : null,
            'avg_tutor_hints_per_problem' => $attemptedPairsCount > 0
                ? round($totalHints / $attemptedPairsCount, 1)
                : 0.0,
            'self_correction_rate' => $completedAnalysesCount > 0
                ? round(($selfCorrectionCount / $completedAnalysesCount) * 100, 1)
                : null,
            'completed_analyses_count' => $completedAnalysesCount,
        ];

        // Teaching recommendations ("Unde să insiști la următoarea oră")
        $hardestProblems = array_values(array_filter(
            $problemStats,
            fn (array $p) => $p['attempted_students_count'] > 0
        ));
        usort($hardestProblems, fn (array $a, array $b) => $a['pass_rate'] <=> $b['pass_rate']);

        $teachingRecommendations = [
            'priority_weaknesses' => array_slice($topWeaknesses, 0, 3),
            'hardest_problems' => array_slice($hardestProblems, 0, 3),
            'ai_focus_highlights' => array_slice(
                array_values(array_unique(array_reverse($recentFocusHighlights))),
                0,
                5
            ),
        ];

        $matrixProblems = [];
        foreach ($problems as $p) {
            $matrixProblems[] = [
                'id' => $p->id,
                'name' => $p->name,
                'difficulty' => $p->difficulty,
                'is_public' => (bool) $p->is_public,
                'max_score' => $allProblemMaxScores[$p->id] ?? 100,
            ];
        }

        return response()->json([
            'classroom' => $classroom->only(['id', 'name', 'invite_code']),
            'scope' => $scope,
            'selected_assignment' => $selectedAssignment !== null
                ? ($assignmentStatsById[$selectedAssignment->id] ?? null)
                : null,
            'assignments' => $assignmentsList,
            'assignment_stats' => $assignmentStats,
            'custom_problems_count' => $classroom->problems->count(),
            'kpis' => $kpis,
            'top_weaknesses' => $topWeaknesses,
            'error_distribution' => $errorDistribution,
            'problem_stats' => $problemStats,
            'students_at_risk' => $studentsAtRisk,
            'matrix' => [
                'problems' => $matrixProblems,
                'rows' => $matrixRows,
            ],
            'teaching_recommendations' => $teachingRecommendations,
        ]);
    }

    public function studentReport(Request $request, string $id, string $studentId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()
            ->with([
                'problems' => fn ($query) => $query
                    ->withSum('testCases as max_score', 'points_weight')
                    ->orderBy('created_at'),
            ])
            ->find($id);

        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la această clasă.'], 403);
        }

        /** @var Profile|null $student */
        $student = $classroom->students()
            ->where('profiles.id', $studentId)
            ->first(['profiles.id', 'profiles.first_name', 'profiles.last_name', 'profiles.email', 'profiles.xp_points', 'profiles.current_streak']);

        if (! $student) {
            return response()->json(['message' => 'Elevul nu este înscris în această clasă.'], 404);
        }

        // Unify custom classroom problems + problems from assignments targeting this student
        $studentAssignments = Assignment::query()
            ->with([
                'problems' => fn ($query) => $query
                    ->withSum('testCases as max_score', 'points_weight'),
            ])
            ->where('classroom_id', $classroom->id)
            ->where(function ($q) use ($student): void {
                $q->where('assign_to_all', true)
                    ->orWhereHas('assignedStudents', fn ($sq) => $sq->where('profiles.id', $student->id));
            })
            ->get();

        [$problemsById, $problemMinCreatedAt] = $this->collectUnifiedProblems(
            $classroom->problems,
            $studentAssignments
        );

        /** @var Collection<int, Problem> $problems */
        $problems = collect(array_values($problemsById));
        $problemIds = array_keys($problemsById);

        $submissions = $this->fetchFilteredStudentSubmissions($student->id, $problemIds, $problemMinCreatedAt);
        $totalHintsUsed = $this->fetchStudentHintsUsed($student->id, $problemIds, $problemMinCreatedAt);

        /** @var array<string, array<int, Submission>> $subsByProblem */
        $subsByProblem = [];
        /** @var array<string, int> $weaknessCounts */
        $weaknessCounts = [];
        $recentAnalyses = [];
        $completedAnalyses = 0;
        $selfCorrected = 0;

        foreach ($submissions as $sub) {
            $subsByProblem[$sub->problem_id][] = $sub;

            /** @var AiSessionAnalysis|null $analysis */
            $analysis = $sub->analysis;
            if ($analysis && $analysis->status === 'completed') {
                $completedAnalyses++;
                if ($analysis->self_correction_observed) {
                    $selfCorrected++;
                }

                foreach ($analysis->weaknesses as $w) {
                    $weaknessCounts[$w] = ($weaknessCounts[$w] ?? 0) + 1;
                }

                $problemObj = $problemsById[$sub->problem_id] ?? null;
                $recentAnalyses[] = [
                    'submission_id' => $sub->id,
                    'problem_id' => $sub->problem_id,
                    'problem_name' => $problemObj?->name ?? 'Problemă',
                    'submission_status' => $sub->status,
                    'score' => $sub->score,
                    'teacher_summary' => $analysis->teacher_summary,
                    'weaknesses' => $analysis->weaknesses,
                    'independence_level' => $analysis->independence_level,
                    'self_correction_observed' => $analysis->self_correction_observed,
                    'error_pattern' => $analysis->error_pattern,
                    'recommended_focus' => $analysis->recommended_focus,
                    'created_at' => $analysis->created_at,
                ];
            }
        }

        arsort($weaknessCounts);
        $weaknessesList = [];
        foreach ($weaknessCounts as $weakness => $occurrences) {
            $weaknessesList[] = [
                'weakness' => $weakness,
                'occurrences' => $occurrences,
            ];
        }

        [$problemHistory, $attemptedProblems, $solvedProblems, $scorePcts] = $this->buildStudentProblemHistory(
            $problems,
            $subsByProblem
        );

        return response()->json([
            'classroom' => $classroom->only(['id', 'name']),
            'student' => $student->only(['id', 'first_name', 'last_name', 'email', 'xp_points', 'current_streak']),
            'summary' => [
                'total_problems' => $problems->count(),
                'attempted_problems' => $attemptedProblems,
                'solved_problems' => $solvedProblems,
                'avg_score' => count($scorePcts) > 0
                    ? round(array_sum($scorePcts) / count($scorePcts), 1)
                    : 0.0,
                'total_submissions' => $submissions->count(),
                'total_hints_used' => $totalHintsUsed,
                'self_correction_rate' => $completedAnalyses > 0
                    ? round(($selfCorrected / $completedAnalyses) * 100, 1)
                    : null,
            ],
            'weaknesses' => $weaknessesList,
            'problem_history' => $problemHistory,
            'recent_analyses' => array_slice($recentAnalyses, 0, 10),
        ]);
    }

    public function submissionAnalysis(Request $request, string $submissionId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Submission|null $submission */
        $submission = Submission::query()
            ->with([
                'problem.classroom:id,teacher_id,name',
                'student:id,first_name,last_name,email',
                'analysis',
            ])
            ->find($submissionId);

        if (! $submission || ! $submission->problem) {
            return response()->json(['message' => 'Submisia nu a fost găsită.'], 404);
        }

        $ownsCustomProblem = $submission->problem->classroom !== null
            && $submission->problem->classroom->teacher_id === $profile->id;

        $assignedInTeacherClassroom = false;
        if (! $ownsCustomProblem) {
            $assignedInTeacherClassroom = DB::table('assignments')
                ->join('classrooms', 'classrooms.id', '=', 'assignments.classroom_id')
                ->join('classroom_students', 'classroom_students.classroom_id', '=', 'classrooms.id')
                ->join('assignment_problems', 'assignment_problems.assignment_id', '=', 'assignments.id')
                ->where('classrooms.teacher_id', $profile->id)
                ->where('classroom_students.student_id', $submission->student_id)
                ->where('assignment_problems.problem_id', $submission->problem_id)
                ->exists();
        }

        if (! $ownsCustomProblem && ! $assignedInTeacherClassroom) {
            return response()->json(['message' => 'Nu ai acces la analiza acestei submisii.'], 403);
        }

        $tutorSessionId = data_get($submission->telemetry, 'tutor_session_id');
        /** @var TutorSession|null $tutorSession */
        $tutorSession = null;

        if (is_string($tutorSessionId) && $tutorSessionId !== '') {
            $tutorSession = TutorSession::query()
                ->with('messages')
                ->where('id', $tutorSessionId)
                ->where('student_id', $submission->student_id)
                ->first();
        }

        if (! $tutorSession) {
            $tutorSession = TutorSession::query()
                ->with('messages')
                ->where('problem_id', $submission->problem_id)
                ->where('student_id', $submission->student_id)
                ->orderByDesc('created_at')
                ->first();
        }

        /** @var AiSessionAnalysis|null $analysis */
        $analysis = $submission->analysis;

        $tutorMessagesList = [];
        if ($tutorSession) {
            foreach ($tutorSession->messages as $m) {
                $tutorMessagesList[] = [
                    'id' => $m->id,
                    'sender' => $m->sender,
                    'content' => $m->content,
                    'hint_level' => $m->hint_level,
                    'helpful' => $m->helpful,
                    'created_at' => $m->created_at,
                ];
            }
        }

        return response()->json([
            'submission' => [
                'id' => $submission->id,
                'problem_id' => $submission->problem_id,
                'student_id' => $submission->student_id,
                'source_code' => $submission->source_code,
                'coding_language' => $submission->coding_language,
                'status' => $submission->status,
                'score' => $submission->score,
                'execution_time_ms' => $submission->execution_time_ms,
                'memory_used_kb' => $submission->memory_used_kb,
                'telemetry' => $submission->telemetry ?? [],
                'created_at' => $submission->created_at,
            ],
            'problem' => [
                'id' => $submission->problem->id,
                'name' => $submission->problem->name,
                'difficulty' => $submission->problem->difficulty,
                'concept_tags' => $submission->problem->concept_tags ?? [],
            ],
            'student' => $submission->student
                ? $submission->student->only(['id', 'first_name', 'last_name', 'email'])
                : null,
            'analysis' => $analysis ? [
                'submission_id' => $analysis->submission_id,
                'status' => $analysis->status,
                'teacher_summary' => $analysis->teacher_summary,
                'weaknesses' => $analysis->weaknesses,
                'independence_level' => $analysis->independence_level,
                'self_correction_observed' => $analysis->self_correction_observed,
                'error_pattern' => $analysis->error_pattern,
                'recommended_focus' => $analysis->recommended_focus,
                'created_at' => $analysis->created_at,
            ] : null,
            'tutor_session' => $tutorSession
                ? $tutorSession->only(['id', 'hints_given_count', 'created_at'])
                : null,
            'tutor_messages' => $tutorMessagesList,
        ]);
    }

    /**
     * @param  array<int, string>  $allEnrolledStudentIds
     * @param  array<string, int>  $enrolledStudentIdLookup
     * @return array<int, string>
     */
    private function resolveAssignmentTargetStudentIds(
        Assignment $assignment,
        array $allEnrolledStudentIds,
        array $enrolledStudentIdLookup
    ): array {
        if ((bool) ($assignment->assign_to_all ?? true)) {
            return $allEnrolledStudentIds;
        }

        $targeted = [];
        foreach ($assignment->assignedStudents as $stu) {
            if (isset($enrolledStudentIdLookup[$stu->id])) {
                $targeted[] = $stu->id;
            }
        }

        return array_values(array_unique($targeted));
    }

    /**
     * @param  array<int, string>  $targetStudentIds
     * @param  Collection<int, Submission>  $allSubmissions
     * @param  array<string, int>  $problemMaxScores
     * @return array<string, mixed>
     */
    private function computeSingleAssignmentStats(
        Assignment $assignment,
        array $targetStudentIds,
        Collection $allSubmissions,
        array $problemMaxScores
    ): array {
        $aProblemIds = $assignment->problems->pluck('id')->all();
        $totalProblems = count($aProblemIds);
        $targetCount = count($targetStudentIds);
        $assignedAt = $assignment->created_at;
        $dueDate = $assignment->due_date;

        $studentLookup = array_flip($targetStudentIds);
        $problemLookup = array_flip($aProblemIds);

        /** @var array<string, array<string, array<int, Submission>>> $subsMap */
        $subsMap = [];
        $totalSubs = 0;
        /** @var array<string, int> $weaknessCounts */
        $weaknessCounts = [];

        foreach ($allSubmissions as $sub) {
            if (! isset($studentLookup[$sub->student_id]) || ! isset($problemLookup[$sub->problem_id])) {
                continue;
            }
            if ($assignedAt !== null && ($sub->created_at === null || $sub->created_at->lt($assignedAt))) {
                continue;
            }

            $subsMap[$sub->student_id][$sub->problem_id][] = $sub;
            $totalSubs++;

            /** @var AiSessionAnalysis|null $analysis */
            $analysis = $sub->analysis;
            if ($analysis && $analysis->status === 'completed') {
                foreach ($analysis->weaknesses as $w) {
                    $weaknessCounts[$w] = ($weaknessCounts[$w] ?? 0) + 1;
                }
            }
        }

        $onTimeCount = 0;
        $lateCount = 0;
        $inProgressCount = 0;
        $notStartedCount = 0;
        $scorePcts = [];

        foreach ($targetStudentIds as $sid) {
            $solvedCount = 0;
            $attemptedCount = 0;
            /** @var Carbon|null $latestFirstAcceptedAt */
            $latestFirstAcceptedAt = null;

            foreach ($aProblemIds as $pid) {
                $pairSubs = $subsMap[$sid][$pid] ?? [];
                if (count($pairSubs) === 0) {
                    continue;
                }
                $attemptedCount++;

                $bestScore = 0;
                $firstAccepted = null;
                foreach ($pairSubs as $sub) {
                    if ($sub->score > $bestScore) {
                        $bestScore = $sub->score;
                    }
                    if ($sub->status === 'accepted' && $firstAccepted === null) {
                        $firstAccepted = $sub->created_at;
                    }
                }

                $maxScore = $problemMaxScores[$pid] ?? 100;
                $scorePcts[] = min(100.0, round(($bestScore / max(1, $maxScore)) * 100, 1));

                if ($firstAccepted !== null) {
                    $solvedCount++;
                    if ($latestFirstAcceptedAt === null || $firstAccepted->gt($latestFirstAcceptedAt)) {
                        $latestFirstAcceptedAt = $firstAccepted;
                    }
                }
            }

            if ($totalProblems > 0 && $solvedCount >= $totalProblems) {
                if ($dueDate !== null && $latestFirstAcceptedAt !== null && $latestFirstAcceptedAt->gt($dueDate)) {
                    $lateCount++;
                } else {
                    $onTimeCount++;
                }
            } elseif ($attemptedCount > 0) {
                $inProgressCount++;
            } else {
                $notStartedCount++;
            }
        }

        arsort($weaknessCounts);
        $completedCount = $onTimeCount + $lateCount;

        return [
            'id' => $assignment->id,
            'title' => $assignment->title,
            'description' => $assignment->description,
            'due_date' => $dueDate?->toIso8601String(),
            'is_overdue' => $dueDate !== null && $dueDate->isPast(),
            'assign_to_all' => (bool) ($assignment->assign_to_all ?? true),
            'problems_count' => $totalProblems,
            'target_students_count' => $targetCount,
            'on_time_count' => $onTimeCount,
            'late_count' => $lateCount,
            'in_progress_count' => $inProgressCount,
            'not_started_count' => $notStartedCount,
            'completed_count' => $completedCount,
            'completion_rate' => $targetCount > 0
                ? round(($completedCount / $targetCount) * 100, 1)
                : 0.0,
            'avg_score' => count($scorePcts) > 0
                ? round(array_sum($scorePcts) / count($scorePcts), 1)
                : 0.0,
            'total_submissions' => $totalSubs,
            'top_weaknesses' => array_slice(array_keys($weaknessCounts), 0, 2),
        ];
    }

    /**
     * Aggregate top weaknesses via PostgreSQL UNNEST(ai_session_analyses.weaknesses)
     * scoped strictly to the filtered submission IDs, with an identical fallback for SQLite tests.
     *
     * @param  Collection<int, Submission>  $submissions
     * @return array<int, array{weakness: string, occurrences: int, affected_students_count: int, affected_percentage: float}>
     */
    private function aggregateClassroomWeaknesses(
        Collection $submissions,
        int $studentsCount
    ): array {
        if ($studentsCount === 0 || $submissions->isEmpty()) {
            return [];
        }

        if (DB::getDriverName() === 'pgsql') {
            $submissionIds = $submissions->pluck('id')->all();
            $placeholders = implode(',', array_fill(0, count($submissionIds), '?'));

            $sql = <<<SQL
                SELECT
                    w AS weakness,
                    COUNT(*)::int AS occurrences,
                    COUNT(DISTINCT s.student_id)::int AS affected_students_count
                FROM ai_session_analyses a
                INNER JOIN submissions s ON s.id = a.submission_id
                CROSS JOIN LATERAL UNNEST(a.weaknesses) AS w
                WHERE a.status = 'completed'
                  AND s.id IN ({$placeholders})
                GROUP BY w
                ORDER BY affected_students_count DESC, occurrences DESC, w ASC
                LIMIT 15
            SQL;

            $rows = DB::select($sql, $submissionIds);

            return array_map(function ($row) use ($studentsCount): array {
                $affected = (int) $row->affected_students_count;

                return [
                    'weakness' => (string) $row->weakness,
                    'occurrences' => (int) $row->occurrences,
                    'affected_students_count' => $affected,
                    'affected_percentage' => round(($affected / $studentsCount) * 100, 1),
                ];
            }, $rows);
        }

        // Fallback aggregation (e.g. SQLite in-memory tests)
        /** @var array<string, array{occurrences: int, students: array<string, bool>}> $stats */
        $stats = [];
        foreach ($submissions as $sub) {
            /** @var AiSessionAnalysis|null $analysis */
            $analysis = $sub->analysis;
            if (! $analysis || $analysis->status !== 'completed') {
                continue;
            }
            foreach ($analysis->weaknesses as $w) {
                if (! isset($stats[$w])) {
                    $stats[$w] = ['occurrences' => 0, 'students' => []];
                }
                $stats[$w]['occurrences']++;
                $stats[$w]['students'][$sub->student_id] = true;
            }
        }

        $result = [];
        foreach ($stats as $weakness => $data) {
            $affected = count($data['students']);
            $result[] = [
                'weakness' => $weakness,
                'occurrences' => $data['occurrences'],
                'affected_students_count' => $affected,
                'affected_percentage' => round(($affected / $studentsCount) * 100, 1),
            ];
        }

        usort($result, function (array $a, array $b): int {
            if ($a['affected_students_count'] !== $b['affected_students_count']) {
                return $b['affected_students_count'] <=> $a['affected_students_count'];
            }
            if ($a['occurrences'] !== $b['occurrences']) {
                return $b['occurrences'] <=> $a['occurrences'];
            }

            return strcmp($a['weakness'], $b['weakness']);
        });

        return array_slice($result, 0, 15);
    }

    /**
     * Collect the union of custom classroom problems and problems used in assignments,
     * tracking the earliest assignment timestamp for catalog problems.
     *
     * @param  Collection<int, Problem>  $customProblems
     * @param  Collection<int, Assignment>  $assignments
     * @return array{0: array<string, Problem>, 1: array<string, Carbon|null>}
     */
    private function collectUnifiedProblems(
        Collection $customProblems,
        Collection $assignments
    ): array {
        /** @var array<string, Problem> $problemsById */
        $problemsById = [];
        /** @var array<string, Carbon|null> $problemMinCreatedAt */
        $problemMinCreatedAt = [];

        foreach ($customProblems as $p) {
            $problemsById[$p->id] = $p;
            $problemMinCreatedAt[$p->id] = null;
        }

        foreach ($assignments as $assignment) {
            foreach ($assignment->problems as $p) {
                if (! isset($problemsById[$p->id])) {
                    $problemsById[$p->id] = $p;
                    $problemMinCreatedAt[$p->id] = $assignment->created_at;
                } elseif (
                    $problemMinCreatedAt[$p->id] !== null
                    && $assignment->created_at !== null
                    && $assignment->created_at->lt($problemMinCreatedAt[$p->id])
                ) {
                    $problemMinCreatedAt[$p->id] = $assignment->created_at;
                }
            }
        }

        return [$problemsById, $problemMinCreatedAt];
    }

    /**
     * @param  Collection<int, Profile>  $students
     * @param  Collection<int, Problem>  $problems
     * @param  array<string, array<string, array<int, Submission>>>  $byStudentProblem
     * @param  array<string, int>  $allProblemMaxScores
     * @return array{0: array<int, array<string, mixed>>, 1: array<int, array<string, mixed>>, 2: int, 3: int, 4: array<int, float>, 5: array<int, int>}
     */
    private function buildMatrixAndRiskData(
        Collection $students,
        Collection $problems,
        array $byStudentProblem,
        array $allProblemMaxScores,
        string $scope,
        ?Carbon $activeDueDate
    ): array {
        $problemsCount = $problems->count();
        $solvedPairsCount = 0;
        $attemptedPairsCount = 0;
        $pairScorePercentages = [];
        $attemptsToAcceptList = [];
        $matrixRows = [];
        $studentsAtRisk = [];

        foreach ($students as $student) {
            $studentSolved = 0;
            $studentAttempted = 0;
            $studentScorePcts = [];
            $studentFailedOnlyProblems = 0;
            $studentTotalFailedSubs = 0;
            $studentLowIndependence = 0;
            $studentHasLateCell = false;
            /** @var array<string, int> $studentWeaknessCounts */
            $studentWeaknessCounts = [];
            $cells = [];

            foreach ($problems as $problem) {
                $maxScore = $allProblemMaxScores[$problem->id] ?? 100;
                $pairSubs = $byStudentProblem[$student->id][$problem->id] ?? [];
                $attemptsCount = count($pairSubs);

                if ($attemptsCount === 0) {
                    $cells[] = [
                        'problem_id' => $problem->id,
                        'status' => 'not_attempted',
                        'best_score' => null,
                        'max_score' => $maxScore,
                        'attempts_count' => 0,
                        'latest_submission_id' => null,
                        'has_analysis' => false,
                        'analysis_status' => null,
                        'submitted_late' => false,
                    ];
                    continue;
                }

                $attemptedPairsCount++;
                $studentAttempted++;

                $bestScore = 0;
                $hasAccepted = false;
                $attemptsUntilFirstAccepted = null;
                /** @var Carbon|null $firstAcceptedAt */
                $firstAcceptedAt = null;
                $preferredSubmission = $pairSubs[$attemptsCount - 1];
                $preferredPriority = -1;

                foreach ($pairSubs as $idx => $sub) {
                    if ($sub->score > $bestScore) {
                        $bestScore = $sub->score;
                    }
                    if ($sub->status === 'accepted') {
                        if (! $hasAccepted) {
                            $hasAccepted = true;
                            $attemptsUntilFirstAccepted = $idx + 1;
                            $firstAcceptedAt = $sub->created_at;
                        }
                    } else {
                        $studentTotalFailedSubs++;
                    }

                    /** @var AiSessionAnalysis|null $analysis */
                    $analysis = $sub->analysis;
                    if ($analysis && $analysis->status === 'completed') {
                        if ($analysis->independence_level === 'low') {
                            $studentLowIndependence++;
                        }
                        foreach ($analysis->weaknesses as $w) {
                            $studentWeaknessCounts[$w] = ($studentWeaknessCounts[$w] ?? 0) + 1;
                        }
                    }

                    $priority = 0;
                    if ($analysis && $analysis->status === 'completed') {
                        $priority = 3;
                    } elseif ($analysis && $analysis->status === 'pending') {
                        $priority = 2;
                    } elseif ($sub->status === 'accepted') {
                        $priority = 1;
                    }

                    if ($priority >= $preferredPriority) {
                        $preferredPriority = $priority;
                        $preferredSubmission = $sub;
                    }
                }

                $cellSubmittedLate = $hasAccepted
                    && $activeDueDate !== null
                    && $firstAcceptedAt !== null
                    && $firstAcceptedAt->gt($activeDueDate);

                if ($cellSubmittedLate) {
                    $studentHasLateCell = true;
                }

                if ($hasAccepted) {
                    $solvedPairsCount++;
                    $studentSolved++;
                    if ($attemptsUntilFirstAccepted !== null) {
                        $attemptsToAcceptList[] = $attemptsUntilFirstAccepted;
                    }
                    $cellStatus = 'accepted';
                } elseif ($bestScore > 0) {
                    $studentFailedOnlyProblems++;
                    $cellStatus = 'partial';
                } else {
                    $studentFailedOnlyProblems++;
                    $cellStatus = 'failed';
                }

                $pct = min(100.0, round(($bestScore / max(1, $maxScore)) * 100, 1));
                $pairScorePercentages[] = $pct;
                $studentScorePcts[] = $pct;

                /** @var AiSessionAnalysis|null $preferredAnalysis */
                $preferredAnalysis = $preferredSubmission->analysis;

                $cells[] = [
                    'problem_id' => $problem->id,
                    'status' => $cellStatus,
                    'best_score' => $bestScore,
                    'max_score' => $maxScore,
                    'attempts_count' => $attemptsCount,
                    'latest_submission_id' => $preferredSubmission->id,
                    'has_analysis' => $preferredAnalysis !== null,
                    'analysis_status' => $preferredAnalysis?->status,
                    'submitted_late' => $cellSubmittedLate,
                ];
            }

            $studentAvgScore = count($studentScorePcts) > 0
                ? round(array_sum($studentScorePcts) / count($studentScorePcts), 1)
                : null;

            $assignmentStatus = null;
            if ($scope === 'assignment') {
                if ($problemsCount > 0 && $studentSolved >= $problemsCount) {
                    $assignmentStatus = $studentHasLateCell ? 'late' : 'on_time';
                } elseif ($studentAttempted > 0) {
                    $assignmentStatus = 'in_progress';
                } else {
                    $assignmentStatus = 'not_started';
                }
            }

            $matrixRows[] = [
                'student' => [
                    'id' => $student->id,
                    'first_name' => $student->first_name,
                    'last_name' => $student->last_name,
                    'email' => $student->email,
                ],
                'attempted_count' => $studentAttempted,
                'solved_count' => $studentSolved,
                'avg_score' => $studentAvgScore,
                'assignment_status' => $assignmentStatus,
                'cells' => $cells,
            ];

            $reasons = [];
            if ($studentAttempted > 0 && $studentAvgScore !== null && $studentAvgScore < 50.0) {
                $reasons[] = "Scor mediu scăzut ({$studentAvgScore}%)";
            }
            if ($studentLowIndependence >= 1) {
                $reasons[] = $studentLowIndependence === 1
                    ? 'Independență scăzută detectată de AI'
                    : "Independență scăzută repetată ({$studentLowIndependence} sesiuni)";
            }
            if (($studentFailedOnlyProblems >= 2) || ($studentTotalFailedSubs >= 3 && $studentSolved === 0)) {
                $reasons[] = 'Rată mare de eșec fără rezolvări finalizate';
            }

            if (count($reasons) > 0) {
                arsort($studentWeaknessCounts);
                $studentsAtRisk[] = [
                    'id' => $student->id,
                    'first_name' => $student->first_name,
                    'last_name' => $student->last_name,
                    'email' => $student->email,
                    'attempted_count' => $studentAttempted,
                    'solved_count' => $studentSolved,
                    'avg_score' => $studentAvgScore ?? 0.0,
                    'low_independence_count' => $studentLowIndependence,
                    'top_weaknesses' => array_slice(array_keys($studentWeaknessCounts), 0, 3),
                    'reasons' => $reasons,
                ];
            }
        }

        usort($studentsAtRisk, function (array $a, array $b): int {
            if ($a['low_independence_count'] !== $b['low_independence_count']) {
                return $b['low_independence_count'] <=> $a['low_independence_count'];
            }

            return $a['avg_score'] <=> $b['avg_score'];
        });

        return [
            $matrixRows,
            $studentsAtRisk,
            $solvedPairsCount,
            $attemptedPairsCount,
            $pairScorePercentages,
            $attemptsToAcceptList,
        ];
    }

    /**
     * @param  Collection<int, Problem>  $problems
     * @param  Collection<int, Profile>  $students
     * @param  array<string, array<string, array<int, Submission>>>  $byStudentProblem
     * @param  array<string, int>  $allProblemMaxScores
     * @return array<int, array<string, mixed>>
     */
    private function buildProblemStats(
        Collection $problems,
        Collection $students,
        array $byStudentProblem,
        array $allProblemMaxScores
    ): array {
        $problemStats = [];

        foreach ($problems as $problem) {
            $attemptedStudents = 0;
            $solvedStudents = 0;
            $attemptsPerStudent = [];
            $durations = [];
            /** @var array<string, int> $problemWeaknessCounts */
            $problemWeaknessCounts = [];

            foreach ($students as $student) {
                $pairSubs = $byStudentProblem[$student->id][$problem->id] ?? [];
                if (count($pairSubs) === 0) {
                    continue;
                }

                $attemptedStudents++;
                $attemptsPerStudent[] = count($pairSubs);

                $solved = false;
                $bestDuration = null;

                foreach ($pairSubs as $sub) {
                    if ($sub->status === 'accepted') {
                        $solved = true;
                        $dur = data_get($sub->telemetry, 'session_duration_sec')
                            ?? data_get($sub->telemetry, 'session_elapsed_seconds');
                        if (is_numeric($dur) && (int) $dur > 0) {
                            $bestDuration = (int) $dur;
                        }
                    }

                    /** @var AiSessionAnalysis|null $analysis */
                    $analysis = $sub->analysis;
                    if ($analysis && $analysis->status === 'completed') {
                        foreach ($analysis->weaknesses as $w) {
                            $problemWeaknessCounts[$w] = ($problemWeaknessCounts[$w] ?? 0) + 1;
                        }
                    }
                }

                if ($solved) {
                    $solvedStudents++;
                }

                if ($bestDuration === null) {
                    $lastSub = $pairSubs[count($pairSubs) - 1];
                    $dur = data_get($lastSub->telemetry, 'session_duration_sec')
                        ?? data_get($lastSub->telemetry, 'session_elapsed_seconds');
                    if (is_numeric($dur) && (int) $dur > 0) {
                        $bestDuration = (int) $dur;
                    }
                }

                if ($bestDuration !== null) {
                    $durations[] = $bestDuration;
                }
            }

            arsort($problemWeaknessCounts);

            $problemStats[] = [
                'id' => $problem->id,
                'name' => $problem->name,
                'difficulty' => $problem->difficulty,
                'is_public' => (bool) $problem->is_public,
                'max_score' => $allProblemMaxScores[$problem->id] ?? 100,
                'attempted_students_count' => $attemptedStudents,
                'solved_students_count' => $solvedStudents,
                'pass_rate' => $attemptedStudents > 0
                    ? round(($solvedStudents / $attemptedStudents) * 100, 1)
                    : 0.0,
                'avg_attempts' => count($attemptsPerStudent) > 0
                    ? round(array_sum($attemptsPerStudent) / count($attemptsPerStudent), 1)
                    : 0.0,
                'avg_duration_sec' => count($durations) > 0
                    ? (int) round(array_sum($durations) / count($durations))
                    : null,
                'top_weaknesses' => array_slice(array_keys($problemWeaknessCounts), 0, 2),
            ];
        }

        return $problemStats;
    }

    /**
     * @param  array<int, string>  $problemIds
     * @param  array<string, Carbon|null>  $problemMinCreatedAt
     * @return Collection<int, Submission>
     */
    private function fetchFilteredStudentSubmissions(
        string $studentId,
        array $problemIds,
        array $problemMinCreatedAt
    ): Collection {
        if (count($problemIds) === 0) {
            return collect();
        }

        /** @var Collection<int, Submission> $rawSubmissions */
        $rawSubmissions = Submission::query()
            ->with('analysis')
            ->whereIn('problem_id', $problemIds)
            ->where('student_id', $studentId)
            ->orderByDesc('created_at')
            ->get([
                'id',
                'problem_id',
                'student_id',
                'coding_language',
                'status',
                'score',
                'execution_time_ms',
                'telemetry',
                'created_at',
            ]);

        /** @var array<int, Submission> $filtered */
        $filtered = [];
        foreach ($rawSubmissions as $sub) {
            $minAt = $problemMinCreatedAt[$sub->problem_id] ?? null;
            if ($minAt !== null && ($sub->created_at === null || $sub->created_at->lt($minAt))) {
                continue;
            }
            $filtered[] = $sub;
        }

        return collect($filtered);
    }

    /**
     * @param  array<int, string>  $problemIds
     * @param  array<string, Carbon|null>  $problemMinCreatedAt
     */
    private function fetchStudentHintsUsed(
        string $studentId,
        array $problemIds,
        array $problemMinCreatedAt
    ): int {
        if (count($problemIds) === 0) {
            return 0;
        }

        /** @var Collection<int, TutorSession> $sessions */
        $sessions = TutorSession::query()
            ->whereIn('problem_id', $problemIds)
            ->where('student_id', $studentId)
            ->get(['problem_id', 'hints_given_count', 'created_at']);

        $totalHints = 0;
        foreach ($sessions as $ts) {
            $minAt = $problemMinCreatedAt[$ts->problem_id] ?? null;
            if ($minAt !== null && ($ts->created_at === null || $ts->created_at->lt($minAt))) {
                continue;
            }
            $totalHints += (int) $ts->hints_given_count;
        }

        return $totalHints;
    }

    /**
     * @param  Collection<int, Problem>  $problems
     * @param  array<string, array<int, Submission>>  $subsByProblem
     * @return array{0: array<int, array<string, mixed>>, 1: int, 2: int, 3: array<int, float>}
     */
    private function buildStudentProblemHistory(
        Collection $problems,
        array $subsByProblem
    ): array {
        $attemptedProblems = 0;
        $solvedProblems = 0;
        $scorePcts = [];
        $problemHistory = [];

        foreach ($problems as $problem) {
            $rawMax = (int) ($problem->getAttribute('max_score') ?? 0);
            $maxScore = $rawMax > 0 ? $rawMax : 100;
            $pairSubs = $subsByProblem[$problem->id] ?? [];
            $attempts = count($pairSubs);

            if ($attempts === 0) {
                $problemHistory[] = [
                    'problem_id' => $problem->id,
                    'problem_name' => $problem->name,
                    'difficulty' => $problem->difficulty,
                    'is_public' => (bool) $problem->is_public,
                    'status' => 'not_attempted',
                    'best_score' => null,
                    'max_score' => $maxScore,
                    'attempts_count' => 0,
                    'latest_submission_id' => null,
                    'last_submitted_at' => null,
                ];
                continue;
            }

            $attemptedProblems++;
            $bestScore = 0;
            $hasAccepted = false;
            $preferredSubmission = $pairSubs[0];

            foreach ($pairSubs as $sub) {
                if ($sub->score > $bestScore) {
                    $bestScore = $sub->score;
                }
                if ($sub->status === 'accepted') {
                    $hasAccepted = true;
                }
                /** @var AiSessionAnalysis|null $analysis */
                $analysis = $sub->analysis;
                if ($analysis && $analysis->status === 'completed' && ! ($preferredSubmission->analysis && $preferredSubmission->analysis->status === 'completed')) {
                    $preferredSubmission = $sub;
                }
            }

            if ($hasAccepted) {
                $solvedProblems++;
            }

            $scorePcts[] = min(100.0, round(($bestScore / max(1, $maxScore)) * 100, 1));

            $problemHistory[] = [
                'problem_id' => $problem->id,
                'problem_name' => $problem->name,
                'difficulty' => $problem->difficulty,
                'is_public' => (bool) $problem->is_public,
                'status' => $hasAccepted ? 'accepted' : ($bestScore > 0 ? 'partial' : 'failed'),
                'best_score' => $bestScore,
                'max_score' => $maxScore,
                'attempts_count' => $attempts,
                'latest_submission_id' => $preferredSubmission->id,
                'last_submitted_at' => $pairSubs[0]->created_at,
            ];
        }

        return [$problemHistory, $attemptedProblems, $solvedProblems, $scorePcts];
    }
}
