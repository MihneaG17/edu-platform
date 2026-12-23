<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\DailyQuiz;
use App\Models\Profile;
use App\Models\QuizQuestion;
use App\Models\Submission;
use App\Services\GamificationService;
use App\Services\QuizGeneratorService;
use App\Support\WeaknessTaxonomy;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class MobileQuizController extends Controller
{
    /**
     * Aggregated overview for the Mobile Home screen:
     * profile + XP/streak, today's quiz status (without triggering generation),
     * top active AI weaknesses from web, 7-day activity strip, and pending assignments count.
     */
    public function profileSummary(Request $request, QuizGeneratorService $generator): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');
        $today = now()->toDateString();

        /** @var DailyQuiz|null $todayQuiz */
        $todayQuiz = DailyQuiz::query()
            ->with('questions')
            ->where('student_id', $profile->id)
            ->whereDate('quiz_date', $today)
            ->first();

        $activeWeaknesses = $generator->getActiveWeaknesses($profile, 5);
        $last7Days = $this->buildActivityCalendar($profile->id, 7);

        $completedQuizzesCount = DailyQuiz::query()
            ->where('student_id', $profile->id)
            ->whereNotNull('completed_at')
            ->count();

        $solvedProblemsCount = Schema::hasTable('submissions')
            ? Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->distinct('problem_id')
                ->count('problem_id')
            : 0;

        $pendingAssignmentsCount = $this->countPendingAssignments($profile);

        return response()->json([
            'profile' => [
                'id' => $profile->id,
                'first_name' => $profile->first_name,
                'last_name' => $profile->last_name,
                'email' => $profile->email,
                'school' => $profile->school,
                'grade_level' => $profile->grade_level,
                'preferred_language' => $profile->preferred_language ?: 'cpp',
                'xp_points' => (int) ($profile->xp_points ?? 0),
                'current_streak' => (int) ($profile->current_streak ?? 0),
                'last_active_date' => $profile->last_active_date
                    ? substr((string) $profile->last_active_date, 0, 10)
                    : null,
            ],
            'stats' => [
                'solved_problems_count' => $solvedProblemsCount,
                'completed_quizzes_count' => $completedQuizzesCount,
                'pending_assignments_count' => $pendingAssignmentsCount,
            ],
            'today_quiz' => $todayQuiz ? $this->formatQuizSummary($todayQuiz) : null,
            'active_weaknesses' => $activeWeaknesses,
            'last_7_days' => $last7Days,
        ]);
    }

    /**
     * Fetch today's Daily Quiz for the authenticated student, generating it on-demand if missing.
     * Uses a per-student/day cache lock + unique constraint fallback to avoid race conditions.
     * Masks `correct_index` and `explanation` on unanswered questions via `toStudentArray()`.
     */
    public function dailyQuiz(Request $request, QuizGeneratorService $generator): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');
        $today = now()->toDateString();

        $quiz = $this->findQuizForDate($profile->id, $today);

        if (! $quiz) {
            $lock = Cache::lock("daily-quiz-gen:{$profile->id}:{$today}", 30);

            $quiz = $lock->block(10, function () use ($profile, $today, $generator): DailyQuiz {
                $existing = $this->findQuizForDate($profile->id, $today);
                if ($existing) {
                    return $existing;
                }

                try {
                    return $generator->createDailyQuiz($profile, $today);
                } catch (QueryException $e) {
                    // Handle rare race condition on UNIQUE(student_id, quiz_date)
                    $raced = $this->findQuizForDate($profile->id, $today);
                    if ($raced) {
                        return $raced;
                    }

                    throw $e;
                }
            });
        }

        return response()->json([
            'quiz' => $this->formatQuizSummary($quiz),
            'questions' => $quiz->questions
                ->map(static fn (QuizQuestion $q): array => $q->toStudentArray())
                ->values()
                ->all(),
        ]);
    }

    /**
     * Submit an answer for a single question in a student's Daily Quiz.
     * Prevents re-answering (`409`), returns immediate feedback + explanation,
     * and awards XP/streak when the final question completes the quiz.
     */
    public function submitAnswer(
        Request $request,
        string $quizId,
        GamificationService $gamificationService
    ): JsonResponse {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $validated = $request->validate([
            'question_id' => ['required', 'uuid'],
            'answer_index' => ['required', 'integer', 'between:0,3'],
        ]);

        /** @var DailyQuiz|null $quiz */
        $quiz = DailyQuiz::query()
            ->with('questions')
            ->find($quizId);

        if (! $quiz) {
            return response()->json(['message' => 'Quiz-ul nu a fost găsit.'], 404);
        }

        if ($quiz->student_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la acest quiz.'], 403);
        }

        /** @var QuizQuestion|null $question */
        $question = $quiz->questions->firstWhere('id', $validated['question_id']);

        if (! $question) {
            return response()->json(['message' => 'Întrebarea nu aparține acestui quiz.'], 404);
        }

        if ($question->isAnswered()) {
            return response()->json([
                'message' => 'Ai răspuns deja la această întrebare.',
                'question' => $question->toStudentArray(),
            ], 409);
        }

        $gamificationResult = null;
        $score = 0;
        $answeredCount = 0;
        $quizCompleted = false;

        DB::transaction(function () use (
            $profile,
            $quiz,
            $question,
            $validated,
            $gamificationService,
            &$gamificationResult,
            &$score,
            &$answeredCount,
            &$quizCompleted
        ): void {
            $question->student_answer_index = (int) $validated['answer_index'];
            $question->answered_at = now();
            $question->save();

            /** @var Collection<int, QuizQuestion> $allQuestions */
            $allQuestions = QuizQuestion::query()
                ->where('quiz_id', $quiz->id)
                ->orderBy('order_index')
                ->get();

            $answeredCount = $allQuestions->whereNotNull('student_answer_index')->count();
            $score = $allQuestions
                ->filter(static fn (QuizQuestion $q): bool => $q->isCorrect() === true)
                ->count();

            $quiz->score = $score;
            $quizCompleted = $answeredCount >= $quiz->total_questions;

            if ($quizCompleted && $quiz->completed_at === null) {
                $quiz->completed_at = now();
                $quiz->save();
                $gamificationResult = $gamificationService->awardDailyQuizCompleted($profile, $quiz);
            } else {
                $quiz->save();
            }
        });

        $freshQuestion = $question->fresh();

        return response()->json([
            'question' => $freshQuestion->toStudentArray(),
            'is_correct' => (bool) $freshQuestion->isCorrect(),
            'correct_index' => $freshQuestion->correct_index,
            'explanation' => $freshQuestion->explanation,
            'score' => $score,
            'answered_count' => $answeredCount,
            'total_questions' => (int) $quiz->total_questions,
            'quiz_completed' => $quizCompleted,
            'gamification' => $gamificationResult,
        ]);
    }

    /**
     * Progress & history endpoint for the Mobile Progress screen:
     * recent quizzes (up to 30), per-concept mastery accuracy, and 14-day streak calendar.
     */
    public function history(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Collection<int, DailyQuiz> $quizzes */
        $quizzes = DailyQuiz::query()
            ->with('questions')
            ->where('student_id', $profile->id)
            ->orderByDesc('quiz_date')
            ->limit(30)
            ->get();

        /** @var array<string, array{answered: int, correct: int}> $conceptStats */
        $conceptStats = [];
        $totalAnswered = 0;
        $totalCorrect = 0;
        $completedCount = 0;

        foreach ($quizzes as $quiz) {
            if ($quiz->isCompleted()) {
                $completedCount++;
            }

            foreach ($quiz->questions as $question) {
                if (! $question->isAnswered()) {
                    continue;
                }

                $totalAnswered++;
                $isCorrect = $question->isCorrect() === true;
                if ($isCorrect) {
                    $totalCorrect++;
                }

                $tag = WeaknessTaxonomy::normalize((string) $question->concept_tag);
                if ($tag === '') {
                    continue;
                }

                if (! isset($conceptStats[$tag])) {
                    $conceptStats[$tag] = ['answered' => 0, 'correct' => 0];
                }
                $conceptStats[$tag]['answered']++;
                if ($isCorrect) {
                    $conceptStats[$tag]['correct']++;
                }
            }
        }

        $conceptMastery = [];
        foreach ($conceptStats as $tag => $stats) {
            $accuracy = $stats['answered'] > 0
                ? (int) round(($stats['correct'] / $stats['answered']) * 100)
                : 0;

            $status = match (true) {
                $accuracy >= 80 => 'remediated',
                $accuracy >= 50 => 'in_progress',
                default => 'needs_work',
            };

            $conceptMastery[] = [
                'tag' => $tag,
                'label' => WeaknessTaxonomy::label($tag),
                'answered' => $stats['answered'],
                'correct' => $stats['correct'],
                'accuracy_pct' => $accuracy,
                'status' => $status,
            ];
        }

        usort($conceptMastery, static function (array $a, array $b): int {
            if ($a['answered'] !== $b['answered']) {
                return $b['answered'] <=> $a['answered'];
            }

            return $b['accuracy_pct'] <=> $a['accuracy_pct'];
        });

        $overallAccuracy = $totalAnswered > 0
            ? (int) round(($totalCorrect / $totalAnswered) * 100)
            : 0;

        return response()->json([
            'summary' => [
                'total_completed_quizzes' => $completedCount,
                'total_answered_questions' => $totalAnswered,
                'overall_accuracy_pct' => $overallAccuracy,
                'current_streak' => (int) ($profile->current_streak ?? 0),
                'total_xp' => (int) ($profile->xp_points ?? 0),
            ],
            'streak_calendar' => $this->buildActivityCalendar($profile->id, 14),
            'concept_mastery' => $conceptMastery,
            'quizzes' => $quizzes
                ->map(fn (DailyQuiz $q): array => $this->formatQuizSummary($q))
                ->values()
                ->all(),
        ]);
    }

    /**
     * Review endpoint for an already completed quiz belonging to the authenticated student.
     */
    public function show(Request $request, string $quizId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var DailyQuiz|null $quiz */
        $quiz = DailyQuiz::query()
            ->with('questions')
            ->find($quizId);

        if (! $quiz) {
            return response()->json(['message' => 'Quiz-ul nu a fost găsit.'], 404);
        }

        if ($quiz->student_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la acest quiz.'], 403);
        }

        if (! $quiz->isCompleted()) {
            return response()->json([
                'message' => 'Acest quiz nu este încă finalizat și nu poate fi revizuit.',
            ], 422);
        }

        return response()->json([
            'quiz' => $this->formatQuizSummary($quiz),
            'questions' => $quiz->questions
                ->map(static fn (QuizQuestion $q): array => $q->toStudentArray())
                ->values()
                ->all(),
        ]);
    }

    private function findQuizForDate(string $studentId, string $date): ?DailyQuiz
    {
        return DailyQuiz::query()
            ->with('questions')
            ->where('student_id', $studentId)
            ->whereDate('quiz_date', $date)
            ->first();
    }

    /**
     * @return array<string, mixed>
     */
    private function formatQuizSummary(DailyQuiz $quiz): array
    {
        return [
            'id' => $quiz->id,
            'quiz_date' => $quiz->quiz_date?->format('Y-m-d') ?? now()->toDateString(),
            'status' => $quiz->progressStatus(),
            'coding_language' => $quiz->coding_language,
            'source_type' => $quiz->source_type,
            'target_weaknesses' => WeaknessTaxonomy::formatList($quiz->target_weaknesses),
            'score' => (int) $quiz->score,
            'total_questions' => (int) $quiz->total_questions,
            'answered_count' => $quiz->answeredCount(),
            'xp_awarded' => (int) $quiz->xp_awarded,
            'completed_at' => $quiz->completed_at?->toIso8601String(),
        ];
    }

    /**
     * Build a chronological N-day activity calendar ending today.
     *
     * @return array<int, array{date: string, completed: bool, score: int|null, total_questions: int|null}>
     */
    private function buildActivityCalendar(string $studentId, int $days): array
    {
        $startDate = now()->subDays(max(0, $days - 1))->startOfDay();

        $quizzes = DailyQuiz::query()
            ->where('student_id', $studentId)
            ->whereDate('quiz_date', '>=', $startDate->toDateString())
            ->get(['quiz_date', 'score', 'total_questions', 'completed_at']);

        $byDate = [];
        foreach ($quizzes as $quiz) {
            $dateKey = $quiz->quiz_date?->format('Y-m-d');
            if ($dateKey !== null) {
                $byDate[$dateKey] = $quiz;
            }
        }

        $calendar = [];
        for ($i = $days - 1; $i >= 0; $i--) {
            $dateStr = now()->subDays($i)->toDateString();
            /** @var DailyQuiz|null $quiz */
            $quiz = $byDate[$dateStr] ?? null;
            $completed = $quiz !== null && $quiz->completed_at !== null;

            $calendar[] = [
                'date' => $dateStr,
                'completed' => $completed,
                'score' => $completed ? (int) $quiz->score : null,
                'total_questions' => $completed ? (int) $quiz->total_questions : null,
            ];
        }

        return $calendar;
    }

    private function countPendingAssignments(Profile $profile): int
    {
        if (
            ! Schema::hasTable('classroom_students')
            || ! Schema::hasTable('assignments')
            || ! Schema::hasTable('assignment_problems')
            || ! Schema::hasTable('submissions')
        ) {
            return 0;
        }

        $classroomIds = $profile->enrolledClassrooms()->pluck('classrooms.id')->all();
        if (count($classroomIds) === 0) {
            return 0;
        }

        $hasAssignToAll = Schema::hasColumn('assignments', 'assign_to_all');
        $hasAssignmentStudents = Schema::hasTable('assignment_students');

        $query = Assignment::query()
            ->with('problems:id')
            ->whereIn('classroom_id', $classroomIds);

        if ($hasAssignToAll && $hasAssignmentStudents) {
            $query->where(function ($q) use ($profile): void {
                $q->where('assign_to_all', true)
                    ->orWhereHas('assignedStudents', function ($sq) use ($profile): void {
                        $sq->where('profiles.id', $profile->id);
                    });
            });
        }

        $assignments = $query->limit(30)->get();
        if ($assignments->isEmpty()) {
            return 0;
        }

        $problemIds = [];
        foreach ($assignments as $a) {
            foreach ($a->problems as $p) {
                $problemIds[$p->id] = true;
            }
        }

        /** @var array<string, array<int, Carbon>> $acceptedTimesByProblem */
        $acceptedTimesByProblem = [];
        if (count($problemIds) > 0) {
            $rows = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->whereIn('problem_id', array_keys($problemIds))
                ->get(['problem_id', 'created_at']);

            foreach ($rows as $row) {
                if ($row->created_at !== null) {
                    $acceptedTimesByProblem[$row->problem_id][] = $row->created_at;
                }
            }
        }

        $pending = 0;
        foreach ($assignments as $assignment) {
            $totalProblems = $assignment->problems->count();
            $assignedAt = $assignment->created_at;
            $solvedCount = 0;

            foreach ($assignment->problems as $p) {
                foreach ($acceptedTimesByProblem[$p->id] ?? [] as $ts) {
                    if ($assignedAt === null || $ts->gte($assignedAt)) {
                        $solvedCount++;
                        break;
                    }
                }
            }

            if ($totalProblems === 0 || $solvedCount < $totalProblems) {
                $pending++;
            }
        }

        return $pending;
    }
}
