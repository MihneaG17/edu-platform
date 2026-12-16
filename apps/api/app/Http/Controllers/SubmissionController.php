<?php

namespace App\Http\Controllers;

use App\Jobs\AnalyzeSubmissionSessionJob;
use App\Models\AiSessionAnalysis;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Models\TutorSession;
use App\Services\CodeRunnerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SubmissionController extends Controller
{
    public function index(Request $request, string $problemId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $problem = Problem::with('classroom:id,teacher_id')->find($problemId);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if (! $this->canAccessProblem($profile, $problem)) {
            return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
        }

        $query = Submission::where('problem_id', $problem->id)
            ->orderByDesc('created_at')
            ->limit(20);

        if ($profile->role === 'teacher') {
            $query->with('student:id,first_name,last_name,email');
        } else {
            $query->where('student_id', $profile->id);
        }

        return response()->json([
            'submissions' => $query->get(),
        ]);
    }

    public function run(
        Request $request,
        string $problemId,
        CodeRunnerService $runner
    ): JsonResponse {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Problem|null $problem */
        $problem = Problem::query()->with(['classroom:id,teacher_id', 'publicTestCases'])->find($problemId);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if (! $this->canAccessProblem($profile, $problem)) {
            return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
        }

        $validated = $request->validate([
            'source_code' => ['required', 'string', 'max:65535'],
            'coding_language' => ['required', 'string', 'in:cpp,python'],
            'custom_input' => ['nullable', 'string', 'max:16384'],
        ]);

        if (array_key_exists('custom_input', $validated) && $validated['custom_input'] !== null) {
            $result = $runner->runCustomInput(
                sourceCode: $validated['source_code'],
                language: $validated['coding_language'],
                customInput: $validated['custom_input'],
                timeLimitMs: (int) ($problem->time_limit_ms ?? 1000),
                memoryLimitMb: (int) ($problem->memory_limit_mb ?? 64),
            );

            return response()->json([
                'mode' => 'custom',
                'custom_result' => $result,
            ]);
        }

        if ($problem->publicTestCases->isEmpty()) {
            return response()->json([
                'message' => 'Problema nu are teste publice configurate. Poți folosi un input custom.',
            ], 422);
        }

        $evaluation = $runner->evaluate(
            sourceCode: $validated['source_code'],
            language: $validated['coding_language'],
            testCases: $problem->publicTestCases,
            timeLimitMs: (int) ($problem->time_limit_ms ?? 1000),
            memoryLimitMb: (int) ($problem->memory_limit_mb ?? 64),
        );

        return response()->json([
            'mode' => 'public_tests',
            'evaluation' => $evaluation,
        ]);
    }

    public function store(
        Request $request,
        string $problemId,
        CodeRunnerService $runner
    ): JsonResponse {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $problem = Problem::with(['classroom:id,teacher_id', 'testCases'])->find($problemId);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if (! $this->canAccessProblem($profile, $problem)) {
            return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
        }

        $validated = $request->validate([
            'source_code' => ['required', 'string', 'max:65535'],
            'coding_language' => ['required', 'string', 'in:cpp,python'],
            'telemetry' => ['nullable', 'array'],
        ]);

        if ($problem->testCases->isEmpty()) {
            return response()->json([
                'message' => 'Problema nu are cazuri de test configurate.',
            ], 422);
        }

        $evaluation = $runner->evaluate(
            sourceCode: $validated['source_code'],
            language: $validated['coding_language'],
            testCases: $problem->testCases,
            timeLimitMs: (int) ($problem->time_limit_ms ?? 1000),
            memoryLimitMb: (int) ($problem->memory_limit_mb ?? 64),
        );

        $telemetry = $this->enrichTelemetryWithOutcome(
            $validated['telemetry'] ?? [],
            $evaluation
        );

        $submission = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $profile->id,
            'source_code' => $validated['source_code'],
            'coding_language' => $validated['coding_language'],
            'status' => $evaluation['status'],
            'score' => $evaluation['score'],
            'execution_time_ms' => $evaluation['execution_time_ms'],
            'memory_used_kb' => null,
            'telemetry' => $telemetry,
        ]);

        // Link active tutor session to the latest submission if present
        $tutorSessionId = data_get($telemetry, 'tutor_session_id');
        if (is_string($tutorSessionId) && $tutorSessionId !== '') {
            TutorSession::query()
                ->where('id', $tutorSessionId)
                ->where('problem_id', $problem->id)
                ->where('student_id', $profile->id)
                ->update(['submission_id' => $submission->id]);
        }

        $gamification = null;
        if ($submission->status === 'accepted') {
            $gamification = $this->applyGamification($profile, $problem, $submission);
        }

        $analysisStatus = null;
        if ($this->shouldDispatchSessionAnalysis($submission, $telemetry)) {
            AiSessionAnalysis::query()->updateOrCreate(
                ['submission_id' => $submission->id],
                [
                    'status' => 'pending',
                    'weaknesses' => [],
                ]
            );
            AnalyzeSubmissionSessionJob::dispatch($submission->id);
            $analysisStatus = 'pending';
        }

        return response()->json([
            'submission' => $submission,
            'evaluation' => $evaluation,
            'analysis_status' => $analysisStatus,
            'gamification' => $gamification,
        ], 201);
    }

    /**
     * @return array{xp_awarded: int, total_xp: int, current_streak: int}
     */
    private function applyGamification(Profile $profile, Problem $problem, Submission $currentSubmission): array
    {
        $alreadySolved = Submission::query()
            ->where('problem_id', $problem->id)
            ->where('student_id', $profile->id)
            ->where('status', 'accepted')
            ->where('id', '!=', $currentSubmission->id)
            ->exists();

        $xpAwarded = 0;
        if (! $alreadySolved) {
            $xpAwarded = match ($problem->difficulty) {
                'hard' => 150,
                'medium' => 100,
                default => 50,
            };
            $profile->xp_points = (int) ($profile->xp_points ?? 0) + $xpAwarded;
        }

        $today = now()->toDateString();
        $yesterday = now()->subDay()->toDateString();
        $hasLastActiveColumn = array_key_exists('last_active_date', $profile->getAttributes());
        $lastActive = $hasLastActiveColumn && $profile->last_active_date
            ? (string) $profile->last_active_date
            : null;

        $streakUpdated = false;
        if ($hasLastActiveColumn && $lastActive !== $today) {
            if ($lastActive === $yesterday) {
                $profile->current_streak = (int) ($profile->current_streak ?? 0) + 1;
            } else {
                $profile->current_streak = 1;
            }
            $profile->last_active_date = $today;
            $streakUpdated = true;
        }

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
     * @param  array<string, mixed>  $telemetry
     */
    private function shouldDispatchSessionAnalysis(Submission $submission, array $telemetry): bool
    {
        if ($submission->status === 'accepted') {
            return true;
        }

        $threshold = (int) config('ai.analysis.failed_attempts_threshold', 3);
        $attemptsInSession = max(
            (int) data_get($telemetry, 'submit_attempts', 0),
            (int) data_get($telemetry, 'attempts_in_session', 0)
        );

        if ($attemptsInSession >= $threshold) {
            return true;
        }

        $failedCount = Submission::query()
            ->where('problem_id', $submission->problem_id)
            ->where('student_id', $submission->student_id)
            ->where('status', '!=', 'accepted')
            ->count();

        return $failedCount >= $threshold;
    }

    /**
     * Append the current submission's evaluation outcome to error_counts and error_timeline.
     *
     * @param  array<string, mixed>  $telemetry
     * @param  array<string, mixed>  $evaluation
     * @return array<string, mixed>
     */
    private function enrichTelemetryWithOutcome(array $telemetry, array $evaluation): array
    {
        $status = (string) ($evaluation['status'] ?? '');
        $atSec = (int) ($telemetry['session_duration_sec'] ?? $telemetry['session_elapsed_seconds'] ?? 0);

        $errorCounts = is_array($telemetry['error_counts'] ?? null)
            ? $telemetry['error_counts']
            : [
                'compilation_error' => 0,
                'wrong_answer' => 0,
                'runtime_error' => 0,
                'time_limit_exceeded' => 0,
            ];

        if (array_key_exists($status, $errorCounts)) {
            $errorCounts[$status] = (int) $errorCounts[$status] + 1;
        }
        $telemetry['error_counts'] = $errorCounts;

        $timeline = is_array($telemetry['error_timeline'] ?? null) ? $telemetry['error_timeline'] : [];

        if (count($timeline) < 50) {
            if ($status === 'compilation_error') {
                $firstLine = collect(explode("\n", (string) ($evaluation['compiler_output'] ?? '')))
                    ->map(fn (string $line) => trim($line))
                    ->first(fn (string $line) => $line !== '');

                $timeline[] = [
                    'at_sec' => $atSec,
                    'type' => 'compilation_error',
                    'summary' => $firstLine ? mb_substr($firstLine, 0, 160) : 'Compilation error',
                ];
            } else {
                $results = is_array($evaluation['results'] ?? null) ? $evaluation['results'] : [];
                $passed = count(array_filter(
                    $results,
                    fn (array $r) => ($r['status'] ?? null) === 'passed'
                ));

                $timeline[] = [
                    'at_sec' => $atSec,
                    'type' => $status,
                    'passed' => $passed,
                    'total' => count($results),
                ];
            }
        }

        $telemetry['error_timeline'] = $timeline;

        return $telemetry;
    }

    private function canAccessProblem(Profile $profile, Problem $problem): bool
    {
        if ((bool) $problem->is_public) {
            return true;
        }

        if (! $problem->classroom) {
            return false;
        }

        if ($profile->role === 'teacher') {
            return $problem->classroom->teacher_id === $profile->id;
        }

        return $problem->classroom->students()
            ->where('profiles.id', $profile->id)
            ->exists();
    }
}
