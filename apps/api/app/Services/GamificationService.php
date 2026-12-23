<?php

namespace App\Services;

use App\Models\DailyQuiz;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

class GamificationService
{
    public const PROBLEM_XP_EASY = 50;
    public const PROBLEM_XP_MEDIUM = 100;
    public const PROBLEM_XP_HARD = 150;

    public const DEFAULT_QUIZ_XP_PER_CORRECT = 10;
    public const DEFAULT_QUIZ_COMPLETION_BONUS = 20;
    public const DEFAULT_QUIZ_PERFECT_BONUS = 10;

    /**
     * Award XP (only on first accepted submission for a problem) and update the student's daily streak.
     *
     * @return array{xp_awarded: int, total_xp: int, current_streak: int}
     */
    public function awardProblemSolved(
        Profile $profile,
        Problem $problem,
        Submission $currentSubmission
    ): array {
        $alreadySolved = Submission::query()
            ->where('problem_id', $problem->id)
            ->where('student_id', $profile->id)
            ->where('status', 'accepted')
            ->where('id', '!=', $currentSubmission->id)
            ->exists();

        $xpAwarded = 0;
        if (! $alreadySolved) {
            $xpAwarded = match ($problem->difficulty) {
                'hard' => self::PROBLEM_XP_HARD,
                'medium' => self::PROBLEM_XP_MEDIUM,
                default => self::PROBLEM_XP_EASY,
            };
            $profile->xp_points = (int) ($profile->xp_points ?? 0) + $xpAwarded;
        }

        $streakUpdated = $this->updateDailyStreak($profile);

        if ($xpAwarded > 0 || $streakUpdated) {
            $profile->save();
        }

        return [
            'xp_awarded' => $xpAwarded,
            'total_xp' => (int) ($profile->xp_points ?? 0),
            'current_streak' => (int) ($profile->current_streak ?? 0),
        ];
    }

    /**
     * Award XP and update the daily streak when a student completes a mobile Daily Quiz.
     * Idempotent: if `xp_awarded` is already > 0 on the quiz, no duplicate XP is granted.
     *
     * @return array{
     *     xp_awarded: int,
     *     total_xp: int,
     *     current_streak: int,
     *     already_awarded: bool
     * }
     */
    public function awardDailyQuizCompleted(Profile $profile, DailyQuiz $quiz): array
    {
        if ((int) ($quiz->xp_awarded ?? 0) > 0) {
            return [
                'xp_awarded' => (int) $quiz->xp_awarded,
                'total_xp' => (int) ($profile->xp_points ?? 0),
                'current_streak' => (int) ($profile->current_streak ?? 0),
                'already_awarded' => true,
            ];
        }

        $xpAwarded = $this->calculateDailyQuizXp(
            score: (int) ($quiz->score ?? 0),
            totalQuestions: (int) ($quiz->total_questions ?? 5),
        );

        DB::transaction(function () use ($profile, $quiz, $xpAwarded): void {
            $quiz->xp_awarded = $xpAwarded;
            if ($quiz->completed_at === null) {
                $quiz->completed_at = now();
            }
            $quiz->save();

            $profile->xp_points = (int) ($profile->xp_points ?? 0) + $xpAwarded;
            $this->updateDailyStreak($profile);
            $profile->save();
        });

        return [
            'xp_awarded' => $xpAwarded,
            'total_xp' => (int) ($profile->xp_points ?? 0),
            'current_streak' => (int) ($profile->current_streak ?? 0),
            'already_awarded' => false,
        ];
    }

    public function calculateDailyQuizXp(int $score, int $totalQuestions): int
    {
        $safeTotal = max(1, $totalQuestions);
        $safeScore = max(0, min($score, $safeTotal));

        $xpPerCorrect = (int) config('ai.quiz.xp_per_correct', self::DEFAULT_QUIZ_XP_PER_CORRECT);
        $completionBonus = (int) config('ai.quiz.xp_completion_bonus', self::DEFAULT_QUIZ_COMPLETION_BONUS);
        $perfectBonus = (int) config('ai.quiz.xp_perfect_bonus', self::DEFAULT_QUIZ_PERFECT_BONUS);

        $isPerfect = $safeScore >= $safeTotal;

        return ($safeScore * $xpPerCorrect)
            + $completionBonus
            + ($isPerfect ? $perfectBonus : 0);
    }

    /**
     * Update `current_streak` and `last_active_date` on the profile (in memory; caller persists).
     * Shared across web problem solves and mobile daily quizzes so activity on either platform
     * maintains the same unified streak without double-counting the same calendar day.
     */
    private function updateDailyStreak(Profile $profile): bool
    {
        if (! array_key_exists('last_active_date', $profile->getAttributes())) {
            return false;
        }

        $today = now()->toDateString();
        $yesterday = now()->subDay()->toDateString();

        $rawLastActive = $profile->last_active_date;
        if ($rawLastActive instanceof DateTimeInterface) {
            $lastActive = $rawLastActive->format('Y-m-d');
        } elseif ($rawLastActive !== null && (string) $rawLastActive !== '') {
            $lastActive = substr((string) $rawLastActive, 0, 10);
        } else {
            $lastActive = null;
        }

        if ($lastActive === $today) {
            return false;
        }

        if ($lastActive === $yesterday) {
            $profile->current_streak = (int) ($profile->current_streak ?? 0) + 1;
        } else {
            $profile->current_streak = 1;
        }

        $profile->last_active_date = $today;

        return true;
    }
}
