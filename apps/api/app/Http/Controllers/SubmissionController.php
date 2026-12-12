<?php

namespace App\Http\Controllers;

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
            'coding_language' => ['required', 'string', 'in:cpp'],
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

        $submission = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $profile->id,
            'source_code' => $validated['source_code'],
            'coding_language' => $validated['coding_language'],
            'status' => $evaluation['status'],
            'score' => $evaluation['score'],
            'execution_time_ms' => $evaluation['execution_time_ms'],
            'memory_used_kb' => null,
            'telemetry' => $validated['telemetry'] ?? [],
        ]);

        // Link active tutor session to the latest submission if present
        $tutorSessionId = data_get($validated, 'telemetry.tutor_session_id');
        if (is_string($tutorSessionId) && $tutorSessionId !== '') {
            TutorSession::where('id', $tutorSessionId)
                ->where('problem_id', $problem->id)
                ->where('student_id', $profile->id)
                ->update(['submission_id' => $submission->id]);
        }

        return response()->json([
            'submission' => $submission,
            'evaluation' => $evaluation,
        ], 201);
    }

    private function canAccessProblem(Profile $profile, Problem $problem): bool
    {
        if ($profile->role === 'teacher') {
            return $problem->classroom->teacher_id === $profile->id;
        }

        return $problem->classroom->students()
            ->where('profiles.id', $profile->id)
            ->exists();
    }
}
