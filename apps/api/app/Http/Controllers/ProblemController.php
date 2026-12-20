<?php

namespace App\Http\Controllers;

use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Models\TutorSession;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProblemController extends Controller
{
    public function store(Request $request, string $classroomId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($classroomId);

        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la această clasă.'], 403);
        }

        $validated = $this->validateProblemPayload($request);

        $problem = DB::transaction(function () use ($classroom, $validated): Problem {
            /** @var Problem $problem */
            $problem = $classroom->problems()->create([
                'name' => trim($validated['name']),
                'description' => trim($validated['description']),
                'difficulty' => $validated['difficulty'],
                'time_limit_ms' => $validated['time_limit_ms'] ?? 1000,
                'memory_limit_mb' => $validated['memory_limit_mb'] ?? 64,
                'concept_tags' => $validated['concept_tags'] ?? [],
                'is_public' => false,
            ]);

            foreach ($validated['test_cases'] as $tc) {
                $problem->testCases()->create([
                    'input_data' => $tc['input_data'],
                    'expected_output' => $tc['expected_output'],
                    'is_hidden' => (bool) ($tc['is_hidden'] ?? true),
                    'points_weight' => (int) ($tc['points_weight'] ?? 10),
                ]);
            }

            return $problem->load('testCases');
        });

        return response()->json([
            'problem' => $problem,
        ], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Problem|null $problem */
        $problem = Problem::query()->with('classroom:id,teacher_id')->find($id);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if ((bool) $problem->is_public || ! $problem->classroom || $problem->classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Poți edita doar problemele custom ale claselor tale.'], 403);
        }

        $validated = $this->validateProblemPayload($request);

        $updated = DB::transaction(function () use ($problem, $validated): Problem {
            $problem->update([
                'name' => trim($validated['name']),
                'description' => trim($validated['description']),
                'difficulty' => $validated['difficulty'],
                'time_limit_ms' => $validated['time_limit_ms'] ?? 1000,
                'memory_limit_mb' => $validated['memory_limit_mb'] ?? 64,
                'concept_tags' => $validated['concept_tags'] ?? [],
            ]);

            $problem->testCases()->delete();

            foreach ($validated['test_cases'] as $tc) {
                $problem->testCases()->create([
                    'input_data' => $tc['input_data'],
                    'expected_output' => $tc['expected_output'],
                    'is_hidden' => (bool) ($tc['is_hidden'] ?? true),
                    'points_weight' => (int) ($tc['points_weight'] ?? 10),
                ]);
            }

            return $problem->fresh('testCases');
        });

        return response()->json([
            'problem' => $updated,
        ]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Problem|null $problem */
        $problem = Problem::query()->with('classroom:id,teacher_id')->find($id);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if ((bool) $problem->is_public || ! $problem->classroom || $problem->classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Poți șterge doar problemele custom ale claselor tale.'], 403);
        }

        $problem->delete();

        return response()->json([
            'message' => 'Problema a fost ștearsă.',
        ]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Problem|null $problem */
        $problem = Problem::query()
            ->with(['classroom:id,teacher_id,name', 'lesson:id,slug,title'])
            ->find($id);

        if (! $problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        $isOwnerTeacher = $profile->role === 'teacher'
            && $problem->classroom !== null
            && $problem->classroom->teacher_id === $profile->id;

        if ((bool) $problem->is_public) {
            // Public catalog problem: any authenticated user has access; students see only public test cases.
            if ($profile->role === 'teacher') {
                $problem->load('testCases');
            } else {
                $problem->setRelation('testCases', $problem->publicTestCases()->get());
            }
        } elseif ($profile->role === 'teacher') {
            if (! $isOwnerTeacher) {
                return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
            }

            $problem->load('testCases');
        } else {
            $isEnrolled = $problem->classroom !== null
                && $problem->classroom->students()->where('profiles.id', $profile->id)->exists();

            if (! $isEnrolled) {
                return response()->json(['message' => 'Nu ești înscris în clasa acestei probleme.'], 403);
            }

            $problem->setRelation('testCases', $problem->publicTestCases()->get());
        }

        $response = [
            'viewer_role' => $profile->role,
            'viewer_preferred_language' => $profile->preferred_language ?: 'cpp',
            'problem' => $problem,
        ];

        if ($request->boolean('include_submissions')) {
            $submissionsQuery = Submission::query()
                ->where('problem_id', $problem->id)
                ->orderByDesc('created_at')
                ->limit(20);

            if ($isOwnerTeacher) {
                $submissionsQuery->with('student:id,first_name,last_name,email');
            } else {
                $submissionsQuery->where('student_id', $profile->id);
            }

            $response['submissions'] = $submissionsQuery->get();
        }

        if ($request->boolean('include_tutor_session')) {
            /** @var TutorSession|null $tutorSession */
            $tutorSession = TutorSession::query()
                ->with('messages')
                ->where('problem_id', $problem->id)
                ->where('student_id', $profile->id)
                ->orderByDesc('created_at')
                ->first();

            $response['tutor_session'] = $tutorSession
                ? $tutorSession->only(['id', 'problem_id', 'student_id', 'submission_id', 'hints_given_count', 'created_at'])
                : null;
            $response['tutor_messages'] = $tutorSession ? $tutorSession->messages : [];
        }

        return response()->json($response);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateProblemPayload(Request $request): array
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:150'],
            'description' => ['required', 'string', 'min:5'],
            'difficulty' => ['required', 'in:easy,medium,hard'],
            'time_limit_ms' => ['nullable', 'integer', 'min:100', 'max:10000'],
            'memory_limit_mb' => ['nullable', 'integer', 'min:16', 'max:1024'],
            'concept_tags' => ['nullable', 'array'],
            'concept_tags.*' => ['string', 'max:50'],
            'test_cases' => ['required', 'array', 'min:1', 'max:20'],
            'test_cases.*.input_data' => ['required', 'string'],
            'test_cases.*.expected_output' => ['required', 'string'],
            'test_cases.*.is_hidden' => ['boolean'],
            'test_cases.*.points_weight' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $totalPoints = 0;
        foreach ($validated['test_cases'] as $tc) {
            $totalPoints += (int) ($tc['points_weight'] ?? 10);
        }

        if ($totalPoints > 100) {
            throw ValidationException::withMessages([
                'test_cases' => [
                    "Suma punctajelor cazurilor de test ({$totalPoints}p) nu poate depăși 100 de puncte.",
                ],
            ]);
        }

        return $validated;
    }
}
