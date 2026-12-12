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

class ProblemController extends Controller
{
    public function store(Request $request, string $classroomId): JsonResponse
    {
        $profile = $request->attributes->get('profile');
        $classroom = Classroom::find($classroomId);

        if (!$classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la această clasă.'], 403);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:150'],
            'description' => ['required', 'string', 'min:5'],
            'difficulty' => ['required', 'in:easy,medium,hard'],
            'time_limit_ms' => ['nullable', 'integer', 'min:100', 'max:10000'],
            'memory_limit_mb' => ['nullable', 'integer', 'min:16', 'max:1024'],
            'concept_tags' => ['nullable', 'array'],
            'concept_tags.*' => ['string', 'max:50'],
            'test_cases' => ['required', 'array', 'min:1'],
            'test_cases.*.input_data' => ['required', 'string'],
            'test_cases.*.expected_output' => ['required', 'string'],
            'test_cases.*.is_hidden' => ['boolean'],
            'test_cases.*.points_weight' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $problem = DB::transaction(function () use ($classroom, $validated): Problem {
            $problem = $classroom->problems()->create([
                'name' => trim($validated['name']),
                'description' => trim($validated['description']),
                'difficulty' => $validated['difficulty'],
                'time_limit_ms' => $validated['time_limit_ms'] ?? 1000,
                'memory_limit_mb' => $validated['memory_limit_mb'] ?? 64,
                'concept_tags' => $validated['concept_tags'] ?? [],
            ]);

            foreach ($validated['test_cases'] as $tc) {
                $problem->testCases()->create([
                    'input_data' => $tc['input_data'],
                    'expected_output' => $tc['expected_output'],
                    'is_hidden' => $tc['is_hidden'] ?? true,
                    'points_weight' => $tc['points_weight'] ?? 10,
                ]);
            }

            return $problem->load('testCases');
        });
        return response()->json([
            'problem' => $problem,
        ], 201);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $problem = Problem::with('classroom:id,teacher_id,name')->find($id);

        if (!$problem) {
            return response()->json(['message' => 'Problema nu a fost găsită.'], 404);
        }

        if ($profile->role === 'teacher') {
            if ($problem->classroom->teacher_id !== $profile->id) {
                return response()->json(['message' => 'Nu ai acces la această problemă.'], 403);
            }

            $problem->load('testCases');
        } else {
            $isEnrolled = $problem->classroom->students()->where('profiles.id', $profile->id)->exists();

            if (!$isEnrolled) {
                return response()->json(['message' => 'Nu ești înscris în clasa acestei probleme.'], 403);
            }

            $problem->setRelation('testCases', $problem->publicTestCases()->get());
        }

        $response = [
            'viewer_role' => $profile->role,
            'problem' => $problem,
        ];

        if ($request->boolean('include_submissions')) {
            $submissionsQuery = Submission::where('problem_id', $problem->id)
                ->orderByDesc('created_at')
                ->limit(20);

            if ($profile->role === 'teacher') {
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
}