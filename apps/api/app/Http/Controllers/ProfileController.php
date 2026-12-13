<?php

namespace App\Http\Controllers;

use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $userId = (string) $request->attributes->get('supabase_user_id');

        /** @var Profile|null $profile */
        $profile = Profile::query()->find($userId);

        if (! $profile) {
            return response()->json(['message' => 'Profile not found.'], 404);
        }

        if ($profile->role === 'teacher') {
            $classroomsCount = $profile->taughtClassrooms()->count();
            $classroomIds = $profile->taughtClassrooms()->pluck('id');
            $problemsCreatedCount = $classroomIds->isNotEmpty()
                ? Problem::query()->whereIn('classroom_id', $classroomIds)->count()
                : 0;

            $stats = [
                'classrooms_count' => $classroomsCount,
                'problems_created_count' => $problemsCreatedCount,
                'solved_problems_count' => 0,
                'total_submissions_count' => 0,
            ];
        } else {
            $classroomsCount = $profile->enrolledClassrooms()->count();
            $totalSubmissions = Submission::query()
                ->where('student_id', $profile->id)
                ->count();
            $solvedProblems = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->distinct('problem_id')
                ->count('problem_id');

            $stats = [
                'classrooms_count' => $classroomsCount,
                'problems_created_count' => 0,
                'solved_problems_count' => $solvedProblems,
                'total_submissions_count' => $totalSubmissions,
            ];
        }

        return response()->json([
            'profile' => $profile,
            'stats' => $stats,
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $userId = (string) $request->attributes->get('supabase_user_id');

        /** @var Profile|null $profile */
        $profile = Profile::query()->find($userId);

        if (! $profile) {
            return response()->json(['message' => 'Profile not found.'], 404);
        }

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'min:1', 'max:60'],
            'last_name' => ['required', 'string', 'min:1', 'max:60'],
            'bio' => ['nullable', 'string', 'max:300'],
            'school' => ['nullable', 'string', 'max:120'],
            'grade_level' => ['nullable', 'string', 'max:40'],
            'preferred_language' => ['nullable', 'string', 'in:cpp,python'],
            'github_url' => ['nullable', 'url', 'max:200'],
        ]);

        // Only update explicitly allowed fields (never role, email, xp_points, or streak)
        $profile->fill([
            'first_name' => trim($validated['first_name']),
            'last_name' => trim($validated['last_name']),
            'bio' => isset($validated['bio']) && trim($validated['bio']) !== '' ? trim($validated['bio']) : null,
            'school' => isset($validated['school']) && trim($validated['school']) !== '' ? trim($validated['school']) : null,
            'grade_level' => isset($validated['grade_level']) && trim($validated['grade_level']) !== '' ? trim($validated['grade_level']) : null,
            'preferred_language' => $validated['preferred_language'] ?? ($profile->preferred_language ?: 'cpp'),
            'github_url' => isset($validated['github_url']) && trim($validated['github_url']) !== '' ? trim($validated['github_url']) : null,
        ]);
        $profile->save();

        return response()->json([
            'profile' => $profile->fresh(),
        ]);
    }
}
