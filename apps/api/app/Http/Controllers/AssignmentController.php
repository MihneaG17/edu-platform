<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AssignmentController extends Controller
{
    public function index(Request $request, string $classroomId): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Classroom|null $classroom */
        $classroom = Classroom::query()->find($classroomId);
        if (! $classroom) {
            return response()->json(['message' => 'Clasa nu a fost găsită.'], 404);
        }

        if (! $this->canViewClassroom($profile, $classroom)) {
            return response()->json(['message' => 'Nu ai acces la această clasă.'], 403);
        }

        $assignments = Assignment::query()
            ->with(['problems:id,classroom_id,is_public,name,difficulty,concept_tags'])
            ->where('classroom_id', $classroom->id)
            ->orderByRaw('due_date IS NULL, due_date ASC')
            ->orderByDesc('created_at')
            ->get();

        $allProblemIds = [];
        foreach ($assignments as $a) {
            foreach ($a->problems as $p) {
                $allProblemIds[$p->id] = true;
            }
        }
        $problemIds = array_keys($allProblemIds);

        $solvedByCurrentUser = [];
        $solvedByStudentMap = [];
        $studentsCount = 0;

        if ($profile->role === 'teacher') {
            $studentIds = $classroom->students()->pluck('profiles.id')->all();
            $studentsCount = count($studentIds);

            if ($studentsCount > 0 && count($problemIds) > 0) {
                $rows = Submission::query()
                    ->whereIn('problem_id', $problemIds)
                    ->whereIn('student_id', $studentIds)
                    ->where('status', 'accepted')
                    ->get(['student_id', 'problem_id']);

                foreach ($rows as $row) {
                    $solvedByStudentMap[$row->student_id][$row->problem_id] = true;
                }
            }
        } elseif (count($problemIds) > 0) {
            $rows = Submission::query()
                ->whereIn('problem_id', $problemIds)
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->pluck('problem_id')
                ->all();

            foreach ($rows as $pid) {
                $solvedByCurrentUser[$pid] = true;
            }
        }

        $formatted = [];
        foreach ($assignments as $assignment) {
            $totalProblems = $assignment->problems->count();
            $isOverdue = $assignment->due_date !== null && $assignment->due_date->isPast();

            $problemsList = [];
            $viewerSolvedCount = 0;
            foreach ($assignment->problems as $p) {
                $isSolved = isset($solvedByCurrentUser[$p->id]);
                if ($isSolved) {
                    $viewerSolvedCount++;
                }
                $problemsList[] = [
                    'id' => $p->id,
                    'name' => $p->name,
                    'difficulty' => $p->difficulty,
                    'is_public' => (bool) $p->is_public,
                    'concept_tags' => $p->concept_tags ?? [],
                    'solved' => $isSolved,
                ];
            }

            $completedStudentsCount = 0;
            if ($profile->role === 'teacher' && $totalProblems > 0) {
                foreach ($solvedByStudentMap as $solvedMap) {
                    $solvedAll = true;
                    foreach ($assignment->problems as $p) {
                        if (! isset($solvedMap[$p->id])) {
                            $solvedAll = false;
                            break;
                        }
                    }
                    if ($solvedAll) {
                        $completedStudentsCount++;
                    }
                }
            }

            $formatted[] = [
                'id' => $assignment->id,
                'classroom_id' => $assignment->classroom_id,
                'title' => $assignment->title,
                'description' => $assignment->description,
                'due_date' => $assignment->due_date?->toIso8601String(),
                'is_overdue' => $isOverdue,
                'created_at' => $assignment->created_at?->toIso8601String(),
                'problems' => $problemsList,
                'total_problems' => $totalProblems,
                'viewer_solved_count' => $viewerSolvedCount,
                'completed_students_count' => $completedStudentsCount,
                'students_count' => $studentsCount,
            ];
        }

        return response()->json([
            'assignments' => $formatted,
        ]);
    }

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

        $validated = $request->validate([
            'title' => ['required', 'string', 'min:2', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'due_date' => ['nullable', 'date'],
            'problem_ids' => ['required', 'array', 'min:1', 'max:30'],
            'problem_ids.*' => ['required', 'uuid'],
        ]);

        $validProblemIds = $this->filterAllowedProblems($classroom->id, $validated['problem_ids']);
        if (count($validProblemIds) === 0) {
            return response()->json([
                'message' => 'Selectează cel puțin o problemă validă din clasă sau din catalogul public.',
            ], 422);
        }

        $assignment = DB::transaction(function () use ($classroom, $validated, $validProblemIds): Assignment {
            /** @var Assignment $assignment */
            $assignment = Assignment::query()->create([
                'classroom_id' => $classroom->id,
                'title' => trim($validated['title']),
                'description' => isset($validated['description']) && trim($validated['description']) !== ''
                    ? trim($validated['description'])
                    : null,
                'due_date' => $validated['due_date'] ?? null,
            ]);

            $syncData = [];
            foreach (array_values($validProblemIds) as $idx => $pid) {
                $syncData[$pid] = ['order_index' => $idx];
            }
            $assignment->problems()->sync($syncData);

            return $assignment->load('problems:id,name,difficulty,is_public');
        });

        return response()->json([
            'assignment' => $assignment,
        ], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Assignment|null $assignment */
        $assignment = Assignment::query()->with('classroom:id,teacher_id')->find($id);
        if (! $assignment) {
            return response()->json(['message' => 'Tema nu a fost găsită.'], 404);
        }

        if (! $assignment->classroom || $assignment->classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la această temă.'], 403);
        }

        $validated = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'min:2', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'due_date' => ['nullable', 'date'],
            'problem_ids' => ['sometimes', 'array', 'min:1', 'max:30'],
            'problem_ids.*' => ['required', 'uuid'],
        ]);

        $updated = DB::transaction(function () use ($assignment, $validated): Assignment {
            $assignment->fill([
                'title' => array_key_exists('title', $validated) ? trim($validated['title']) : $assignment->title,
                'description' => array_key_exists('description', $validated)
                    ? (trim((string) $validated['description']) !== '' ? trim((string) $validated['description']) : null)
                    : $assignment->description,
                'due_date' => array_key_exists('due_date', $validated) ? $validated['due_date'] : $assignment->due_date,
            ]);
            $assignment->save();

            if (array_key_exists('problem_ids', $validated)) {
                $validProblemIds = $this->filterAllowedProblems($assignment->classroom_id, $validated['problem_ids']);
                $syncData = [];
                foreach (array_values($validProblemIds) as $idx => $pid) {
                    $syncData[$pid] = ['order_index' => $idx];
                }
                $assignment->problems()->sync($syncData);
            }

            return $assignment->fresh('problems:id,name,difficulty,is_public');
        });

        return response()->json([
            'assignment' => $updated,
        ]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var Assignment|null $assignment */
        $assignment = Assignment::query()->with('classroom:id,teacher_id')->find($id);
        if (! $assignment) {
            return response()->json(['message' => 'Tema nu a fost găsită.'], 404);
        }

        if (! $assignment->classroom || $assignment->classroom->teacher_id !== $profile->id) {
            return response()->json(['message' => 'Nu ai acces la această temă.'], 403);
        }

        $assignment->delete();

        return response()->json([
            'message' => 'Tema a fost ștearsă.',
        ]);
    }

    /**
     * @param  array<int, string>  $requestedIds
     * @return array<int, string>
     */
    private function filterAllowedProblems(string $classroomId, array $requestedIds): array
    {
        $unique = array_values(array_unique($requestedIds));
        $allowed = Problem::query()
            ->whereIn('id', $unique)
            ->where(function ($q) use ($classroomId) {
                $q->where('is_public', true)
                    ->orWhere('classroom_id', $classroomId);
            })
            ->pluck('id')
            ->all();

        $allowedMap = array_flip($allowed);

        return array_values(array_filter($unique, fn (string $id) => isset($allowedMap[$id])));
    }

    private function canViewClassroom(Profile $profile, Classroom $classroom): bool
    {
        if ($profile->role === 'teacher') {
            return $classroom->teacher_id === $profile->id;
        }

        return $classroom->students()->where('profiles.id', $profile->id)->exists();
    }
}
