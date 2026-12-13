<?php

namespace App\Http\Controllers;

use App\Models\AiSessionAnalysis;
use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Models\TutorSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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

        /** @var Collection<int, Profile> $students */
        $students = $classroom->students
            ->sortBy(fn (Profile $s) => mb_strtolower(trim(($s->last_name ?? '') . ' ' . ($s->first_name ?? '') . ' ' . ($s->email ?? ''))))
            ->values();

        /** @var Collection<int, Problem> $problems */
        $problems = $classroom->problems->values();

        $studentIds = $students->pluck('id')->all();
        $problemIds = $problems->pluck('id')->all();
        $studentsCount = count($studentIds);
        $problemsCount = count($problemIds);

        /** @var Collection<int, Submission> $submissions */
        $submissions = collect();
        /** @var Collection<int, TutorSession> $tutorSessions */
        $tutorSessions = collect();

        if ($studentsCount > 0 && $problemsCount > 0) {
            $submissions = Submission::query()
                ->with('analysis')
                ->whereIn('problem_id', $problemIds)
                ->whereIn('student_id', $studentIds)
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

            $tutorSessions = TutorSession::query()
                ->whereIn('problem_id', $problemIds)
                ->whereIn('student_id', $studentIds)
                ->get(['id', 'problem_id', 'student_id', 'hints_given_count']);
        }

        // Map problem max scores (fallback to 100 if no test cases configured)
        /** @var array<string, int> $problemMaxScores */
        $problemMaxScores = [];
        foreach ($problems as $problem) {
            $rawMax = (int) ($problem->getAttribute('max_score') ?? 0);
            $problemMaxScores[$problem->id] = $rawMax > 0 ? $rawMax : 100;
        }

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

        // Compute top_weaknesses (native PostgreSQL UNNEST on pgsql; identical PHP fallback on SQLite tests)
        $topWeaknesses = $this->aggregateClassroomWeaknesses(
            $problemIds,
            $studentIds,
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
            /** @var array<string, int> $studentWeaknessCounts */
            $studentWeaknessCounts = [];
            $cells = [];

            foreach ($problems as $problem) {
                $maxScore = $problemMaxScores[$problem->id];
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
                    ];
                    continue;
                }

                $attemptedPairsCount++;
                $studentAttempted++;

                $bestScore = 0;
                $hasAccepted = false;
                $attemptsUntilFirstAccepted = null;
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

                    // Priority for drill-down click: completed analysis (3) > pending analysis (2) > accepted (1) > latest (0)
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
                ];
            }

            $studentAvgScore = count($studentScorePcts) > 0
                ? round(array_sum($studentScorePcts) / count($studentScorePcts), 1)
                : null;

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
                'cells' => $cells,
            ];

            // Evaluate risk flags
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

        // Compute per-problem statistics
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
                'max_score' => $problemMaxScores[$problem->id],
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
                'max_score' => $problemMaxScores[$p->id],
            ];
        }

        return response()->json([
            'classroom' => $classroom->only(['id', 'name', 'invite_code']),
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

        /** @var Collection<int, Problem> $problems */
        $problems = $classroom->problems->values();
        $problemIds = $problems->pluck('id')->all();

        /** @var Collection<int, Submission> $submissions */
        $submissions = count($problemIds) > 0
            ? Submission::query()
                ->with('analysis')
                ->whereIn('problem_id', $problemIds)
                ->where('student_id', $student->id)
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
                ])
            : collect();

        $totalHintsUsed = count($problemIds) > 0
            ? (int) TutorSession::query()
                ->whereIn('problem_id', $problemIds)
                ->where('student_id', $student->id)
                ->sum('hints_given_count')
            : 0;

        /** @var array<string, Problem> $problemsById */
        $problemsById = [];
        foreach ($problems as $p) {
            $problemsById[$p->id] = $p;
        }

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
            $preferredSubmission = $pairSubs[0]; // ordered desc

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
                'status' => $hasAccepted ? 'accepted' : ($bestScore > 0 ? 'partial' : 'failed'),
                'best_score' => $bestScore,
                'max_score' => $maxScore,
                'attempts_count' => $attempts,
                'latest_submission_id' => $preferredSubmission->id,
                'last_submitted_at' => $pairSubs[0]->created_at,
            ];
        }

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

        if (! $submission->problem->classroom || $submission->problem->classroom->teacher_id !== $profile->id) {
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
     * Aggregate top weaknesses via PostgreSQL UNNEST(ai_session_analyses.weaknesses),
     * with an equivalent fallback for SQLite unit tests.
     *
     * @param  array<int, string>  $problemIds
     * @param  array<int, string>  $studentIds
     * @param  Collection<int, Submission>  $submissions
     * @return array<int, array{weakness: string, occurrences: int, affected_students_count: int, affected_percentage: float}>
     */
    private function aggregateClassroomWeaknesses(
        array $problemIds,
        array $studentIds,
        Collection $submissions,
        int $studentsCount
    ): array {
        if ($studentsCount === 0 || count($problemIds) === 0) {
            return [];
        }

        if (DB::getDriverName() === 'pgsql') {
            $problemPlaceholders = implode(',', array_fill(0, count($problemIds), '?'));
            $studentPlaceholders = implode(',', array_fill(0, count($studentIds), '?'));

            $sql = <<<SQL
                SELECT
                    w AS weakness,
                    COUNT(*)::int AS occurrences,
                    COUNT(DISTINCT s.student_id)::int AS affected_students_count
                FROM ai_session_analyses a
                INNER JOIN submissions s ON s.id = a.submission_id
                CROSS JOIN LATERAL UNNEST(a.weaknesses) AS w
                WHERE a.status = 'completed'
                  AND s.problem_id IN ({$problemPlaceholders})
                  AND s.student_id IN ({$studentPlaceholders})
                GROUP BY w
                ORDER BY affected_students_count DESC, occurrences DESC, w ASC
                LIMIT 15
            SQL;

            $rows = DB::select($sql, array_merge($problemIds, $studentIds));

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
}
