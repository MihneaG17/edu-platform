<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\Classroom;
use App\Models\ClassroomMaterial;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ClassroomController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        if ($profile->role === 'teacher') {
            $classrooms = $profile->taughtClassrooms()->withCount(['students', 'problems'])
                ->orderByDesc('created_at')->get();
        } else {
            $classrooms = $profile->enrolledClassrooms()
                ->with('teacher:id,first_name,last_name')
                ->withCount('problems')
                ->orderByDesc('created_at')
                ->get();

            $classroomIds = $classrooms->pluck('id')->all();
            $pendingByClassroom = [];

            if (count($classroomIds) > 0) {
                $assignments = Assignment::query()
                    ->with('problems:id')
                    ->whereIn('classroom_id', $classroomIds)
                    ->where(function ($q) use ($profile): void {
                        $q->where('assign_to_all', true)
                            ->orWhereHas('assignedStudents', function ($sq) use ($profile): void {
                                $sq->where('profiles.id', $profile->id);
                            });
                    })
                    ->get();

                $allProblemIds = [];
                foreach ($assignments as $a) {
                    foreach ($a->problems as $p) {
                        $allProblemIds[$p->id] = true;
                    }
                }

                /** @var array<string, array<int, \Illuminate\Support\Carbon>> $acceptedTimesByProblem */
                $acceptedTimesByProblem = [];
                if (count($allProblemIds) > 0) {
                    $rows = Submission::query()
                        ->where('student_id', $profile->id)
                        ->where('status', 'accepted')
                        ->whereIn('problem_id', array_keys($allProblemIds))
                        ->orderBy('created_at')
                        ->get(['problem_id', 'created_at']);

                    foreach ($rows as $row) {
                        if ($row->created_at !== null) {
                            $acceptedTimesByProblem[$row->problem_id][] = $row->created_at;
                        }
                    }
                }

                foreach ($assignments as $a) {
                    $totalProblems = $a->problems->count();
                    $assignedAt = $a->created_at;
                    $solvedCount = 0;
                    foreach ($a->problems as $p) {
                        $timestamps = $acceptedTimesByProblem[$p->id] ?? [];
                        foreach ($timestamps as $ts) {
                            if ($assignedAt === null || $ts->gte($assignedAt)) {
                                $solvedCount++;
                                break;
                            }
                        }
                    }

                    if ($totalProblems === 0 || $solvedCount < $totalProblems) {
                        $pendingByClassroom[$a->classroom_id] = ($pendingByClassroom[$a->classroom_id] ?? 0) + 1;
                    }
                }
            }

            foreach ($classrooms as $classroom) {
                $classroom->setAttribute(
                    'pending_assignments_count',
                    $pendingByClassroom[$classroom->id] ?? 0
                );
            }
        }

        return response()->json([
            'profile' => $profile->only(['id', 'first_name', 'last_name', 'email', 'role', 'xp_points', 'current_streak']),
            'classrooms' => $classrooms,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:100'],
        ]);

        do {
            $inviteCode = Str::upper(Str::random(6));
        } while (Classroom::where('invite_code', $inviteCode)->exists());

        $classroom = Classroom::create([
            'teacher_id' => $profile->id,
            'name' => trim($validated['name']),
            'invite_code' => $inviteCode,
        ]);

        return response()->json([
            'classroom' => $classroom,
        ], 201);
    }

    public function join(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $validated = $request->validate([
            'invite_code' => ['required', 'string'],
        ]);

        $code = Str::upper(trim($validated['invite_code']));

        $classroom = Classroom::where('invite_code', $code)->first();

        if (!$classroom) {
            return response()->json([
                'message' => 'Cod de invitatie invalid',
            ], 404);
        }

        $classroom->students()->syncWithoutDetaching([$profile->id]);

        return response()->json([
            'message' => 'Te-ai înscris cu succes în clasă.',
            'classroom' => $classroom,
        ]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');
        $classroom = Classroom::with([
            'teacher:id,first_name,last_name',
            'problems' => fn($query) => $query->orderByDesc('created_at'),
        ])->find($id);
        if (!$classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }
        if ($profile->role === 'teacher') {
            if ($classroom->teacher_id !== $profile->id) {
                return response()->json(['message' => 'Nu ai acces la această clasă.'], 403);
            }
            $classroom->load([
                'students:id,first_name,last_name,email',
                'problems.testCases',
            ]);
        } else {
            $isEnrolled = $classroom->students()
                ->where('profiles.id', $profile->id)
                ->exists();
            if (!$isEnrolled) {
                return response()->json(['message' => 'Nu ești înscris în această clasă.'], 403);
            }
        }
        $payload = [
            'viewer_role' => $profile->role,
            'classroom' => $classroom,
        ];

        if ($request->boolean('include_workspace')) {
            $assignmentsData = app(AssignmentController::class)
                ->index($request, $id)
                ->getData(true);

            $materials = ClassroomMaterial::query()
                ->withCount('chunks')
                ->where('classroom_id', $classroom->id)
                ->orderByDesc('created_at')
                ->get(['id', 'classroom_id', 'title', 'content_text', 'created_at']);

            $catalogProblems = [];
            if ($profile->role === 'teacher') {
                $publicProblems = Problem::query()
                    ->with(['lesson.chapter.grade'])
                    ->where('is_public', true)
                    ->orderBy('created_at')
                    ->get(['id', 'lesson_id', 'name', 'difficulty']);

                foreach ($publicProblems as $p) {
                    $catalogProblems[] = [
                        'id' => $p->id,
                        'name' => $p->name,
                        'difficulty' => $p->difficulty,
                        'lesson' => $p->lesson ? [
                            'slug' => $p->lesson->slug,
                            'title' => $p->lesson->title,
                            'chapter' => $p->lesson->chapter?->title,
                            'grade' => $p->lesson->chapter?->grade?->title,
                        ] : null,
                    ];
                }
            }

            $payload['assignments'] = $assignmentsData['assignments'] ?? [];
            $payload['materials'] = $materials;
            $payload['catalog_problems'] = $catalogProblems;
        }

        return response()->json($payload);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($id);

        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Doar profesorul proprietar poate șterge această clasă.'], 403);
        }

        DB::transaction(function () use ($classroom): void {
            // 1. Disassociate enrolled students (profiles, XP & streak remain intact)
            $classroom->students()->detach();

            // 2. Delete classroom assignments and their pivot links (public catalog problems remain intact)
            $assignmentIds = Assignment::query()
                ->where('classroom_id', $classroom->id)
                ->pluck('id')
                ->all();

            if (count($assignmentIds) > 0) {
                DB::table('assignment_problems')->whereIn('assignment_id', $assignmentIds)->delete();
                DB::table('assignment_students')->whereIn('assignment_id', $assignmentIds)->delete();
                Assignment::query()->whereIn('id', $assignmentIds)->delete();
            }

            // 3. Delete classroom study materials and their vector chunks
            $materialIds = ClassroomMaterial::query()
                ->where('classroom_id', $classroom->id)
                ->pluck('id')
                ->all();

            if (count($materialIds) > 0) {
                DB::table('classroom_material_chunks')->whereIn('material_id', $materialIds)->delete();
                ClassroomMaterial::query()->whereIn('id', $materialIds)->delete();
            }

            // 4. Delete custom problems belonging strictly to this classroom (never public catalog problems)
            Problem::query()
                ->where('classroom_id', $classroom->id)
                ->where('is_public', false)
                ->delete();

            // 5. Delete the classroom itself
            $classroom->delete();
        });

        return response()->json([
            'message' => 'Clasa și datele asociate (teme, probleme custom, materiale) au fost șterse.',
        ]);
    }

    public function removeStudent(Request $request, string $id, string $studentId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($id);

        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if ($classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Doar profesorul proprietar poate exclude elevi din această clasă.'], 403);
        }

        $isEnrolled = $classroom->students()
            ->where('profiles.id', $studentId)
            ->exists();

        if (! $isEnrolled) {
            return response()->json(['message' => 'Elevul nu este înscris în această clasă.'], 404);
        }

        DB::transaction(function () use ($classroom, $studentId): void {
            $classroom->students()->detach($studentId);

            $assignmentIds = Assignment::query()
                ->where('classroom_id', $classroom->id)
                ->pluck('id')
                ->all();

            if (count($assignmentIds) > 0) {
                DB::table('assignment_students')
                    ->whereIn('assignment_id', $assignmentIds)
                    ->where('student_id', $studentId)
                    ->delete();
            }
        });

        return response()->json([
            'message' => 'Elevul a fost exclus din clasă.',
        ]);
    }
}