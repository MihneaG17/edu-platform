<?php

namespace App\Http\Controllers;

use App\Exceptions\AiTutorException;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\TutorMessage;
use App\Models\TutorSession;
use App\Services\AiTutorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TutorController extends Controller
{
    public function session(Request $request, string $problemId): JsonResponse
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

        /** @var TutorSession|null $session */
        $session = TutorSession::query()
            ->with('messages')
            ->where('problem_id', $problem->id)
            ->where('student_id', $profile->id)
            ->orderByDesc('created_at')
            ->first();

        return response()->json([
            'session' => $session ? $session->only(['id', 'problem_id', 'student_id', 'submission_id', 'hints_given_count', 'created_at']) : null,
            'messages' => $session ? $session->messages : [],
        ]);
    }

    public function storeMessage(
        Request $request,
        string $problemId,
        AiTutorService $tutorService
    ): JsonResponse {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $problem = Problem::with(['classroom:id,teacher_id', 'publicTestCases'])->find($problemId);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if (! $this->canAccessProblem($profile, $problem)) {
            return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
        }

        $validated = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:2000'],
            'source_code' => ['nullable', 'string', 'max:65535'],
            'coding_language' => ['nullable', 'string', 'in:cpp,python'],
            'last_evaluation_error' => ['nullable', 'string', 'max:4000'],
            'requested_hint_level' => ['nullable', 'integer', 'min:1', 'max:3'],
        ]);

        $hintLevel = (int) ($validated['requested_hint_level'] ?? 1);
        $codingLanguage = (string) ($validated['coding_language'] ?? 'cpp');
        $studentContent = trim($validated['message']);
        $sourceCode = $validated['source_code'] ?? null;
        $errorContext = $validated['last_evaluation_error'] ?? null;

        /** @var TutorSession|null $session */
        $session = TutorSession::query()
            ->where('problem_id', $problem->id)
            ->where('student_id', $profile->id)
            ->orderByDesc('created_at')
            ->first();

        $recentMessages = $session
            ? $session->messages()->reorder('created_at', 'desc')->limit(10)->get()->reverse()->values()
            : collect();

        try {
            $replyText = $tutorService->generateReply(
                problem: $problem,
                publicTestCases: $problem->publicTestCases,
                recentMessages: $recentMessages,
                studentMessage: $studentContent,
                sourceCode: $sourceCode,
                codingLanguage: $codingLanguage,
                lastEvaluationError: $errorContext,
                hintLevel: $hintLevel
            );
        } catch (AiTutorException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], $e->statusCode);
        }

        $result = DB::transaction(function () use (
            $session,
            $problem,
            $profile,
            $studentContent,
            $sourceCode,
            $errorContext,
            $replyText,
            $hintLevel
        ): array {
            if (! $session) {
                $session = TutorSession::create([
                    'problem_id' => $problem->id,
                    'student_id' => $profile->id,
                    'hints_given_count' => 0,
                ]);
            }

            $studentMessage = $session->messages()->create([
                'sender' => 'student',
                'content' => $studentContent,
                'hint_level' => null,
                'code_snapshot' => $sourceCode !== null ? mb_substr($sourceCode, 0, 8000) : null,
                'error_context' => $errorContext !== null ? mb_substr($errorContext, 0, 2000) : null,
            ]);

            $tutorMessage = $session->messages()->create([
                'sender' => 'tutor',
                'content' => $replyText,
                'hint_level' => $hintLevel,
                'code_snapshot' => null,
                'error_context' => null,
            ]);

            $session->increment('hints_given_count');
            $session->refresh();

            return [
                'session' => $session,
                'student_message' => $studentMessage,
                'tutor_message' => $tutorMessage,
            ];
        });

        return response()->json($result, 201);
    }

    public function feedback(Request $request, string $messageId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $validated = $request->validate([
            'helpful' => ['required', 'boolean'],
        ]);

        /** @var TutorMessage|null $message */
        $message = TutorMessage::query()->with('session')->find($messageId);

        if (! $message || $message->sender !== 'tutor') {
            return response()->json(['message' => 'Mesajul tutorului nu a fost găsit.'], 404);
        }

        if (! $message->session || $message->session->student_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la acest mesaj.'], 403);
        }

        $message->helpful = (bool) $validated['helpful'];
        $message->save();

        return response()->json([
            'message' => $message->only(['id', 'session_id', 'sender', 'content', 'hint_level', 'helpful', 'created_at']),
        ]);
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
