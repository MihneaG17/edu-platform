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

        $assignmentsQuery = Assignment::query()
            ->with([
                'problems:id,classroom_id,is_public,name,difficulty,concept_tags',
                'assignedStudents:id,first_name,last_name,email',
            ])
            ->where('classroom_id', $classroom->id);

        if ($profile->role !== 'teacher') {
            $assignmentsQuery->where(function ($q) use ($profile): void {
                $q->where('assign_to_all', true)
                    ->orWhereHas('assignedStudents', function ($sq) use ($profile): void {
                        $sq->where('profiles.id', $profile->id);
                    });
            });
        }

        $assignments = $assignmentsQuery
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

        /** @var array<string, array<int, \Illuminate\Support\Carbon>> $acceptedTimesByCurrentUser */
        $acceptedTimesByCurrentUser = [];
        /** @var array<string, array<string, array<int, \Illuminate\Support\Carbon>>> $acceptedTimesByStudentMap */
        $acceptedTimesByStudentMap = [];
        $allClassroomStudents = [];

        if ($profile->role === 'teacher') {
            $enrolled = $classroom->students()
                ->orderBy('profiles.first_name')
                ->orderBy('profiles.last_name')
                ->get(['profiles.id', 'profiles.first_name', 'profiles.last_name', 'profiles.email']);

            foreach ($enrolled as $stu) {
                $allClassroomStudents[$stu->id] = [
                    'id' => $stu->id,
                    'first_name' => $stu->first_name,
                    'last_name' => $stu->last_name,
                    'email' => $stu->email,
                ];
            }

            $allClassroomStudentIds = array_keys($allClassroomStudents);
            if (count($allClassroomStudentIds) > 0 && count($problemIds) > 0) {
                $rows = Submission::query()
                    ->whereIn('problem_id', $problemIds)
                    ->whereIn('student_id', $allClassroomStudentIds)
                    ->where('status', 'accepted')
                    ->orderBy('created_at')
                    ->get(['student_id', 'problem_id', 'created_at']);

                foreach ($rows as $row) {
                    if ($row->created_at !== null) {
                        $acceptedTimesByStudentMap[$row->student_id][$row->problem_id][] = $row->created_at;
                    }
                }
            }
        } elseif (count($problemIds) > 0) {
            $rows = Submission::query()
                ->whereIn('problem_id', $problemIds)
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->orderBy('created_at')
                ->get(['problem_id', 'created_at']);

            foreach ($rows as $row) {
                if ($row->created_at !== null) {
                    $acceptedTimesByCurrentUser[$row->problem_id][] = $row->created_at;
                }
            }
        }

        $findFirstAcceptedSince = static function (array $timestamps, ?\Illuminate\Support\Carbon $since): ?\Illuminate\Support\Carbon {
            foreach ($timestamps as $ts) {
                if ($since === null || $ts->gte($since)) {
                    return $ts;
                }
            }

            return null;
        };

        $formatted = [];
        foreach ($assignments as $assignment) {
            $totalProblems = $assignment->problems->count();
            $assignedAt = $assignment->created_at;
            $dueDate = $assignment->due_date;
            $isOverdue = $dueDate !== null && $dueDate->isPast();
            $assignToAll = (bool) ($assignment->assign_to_all ?? true);

            $problemsList = [];
            $viewerSolvedCount = 0;
            $viewerHasLateProblem = false;
            /** @var \Illuminate\Support\Carbon|null $viewerLatestFirstAcceptedAt */
            $viewerLatestFirstAcceptedAt = null;

            foreach ($assignment->problems as $p) {
                $firstAcceptedAt = $findFirstAcceptedSince(
                    $acceptedTimesByCurrentUser[$p->id] ?? [],
                    $assignedAt
                );
                $isSolved = $firstAcceptedAt !== null;
                $solvedLate = $isSolved && $dueDate !== null && $firstAcceptedAt->gt($dueDate);

                if ($isSolved) {
                    $viewerSolvedCount++;
                    if ($solvedLate) {
                        $viewerHasLateProblem = true;
                    }
                    if ($viewerLatestFirstAcceptedAt === null || $firstAcceptedAt->gt($viewerLatestFirstAcceptedAt)) {
                        $viewerLatestFirstAcceptedAt = $firstAcceptedAt;
                    }
                }

                $problemsList[] = [
                    'id' => $p->id,
                    'name' => $p->name,
                    'difficulty' => $p->difficulty,
                    'is_public' => (bool) $p->is_public,
                    'concept_tags' => $p->concept_tags ?? [],
                    'solved' => $isSolved,
                    'solved_late' => $solvedLate,
                ];
            }

            $viewerCompleted = $totalProblems > 0 && $viewerSolvedCount >= $totalProblems;
            $viewerCompletedAt = $viewerCompleted ? $viewerLatestFirstAcceptedAt : null;
            $viewerSubmittedLate = $dueDate !== null && (
                $viewerCompleted
                    ? ($viewerCompletedAt !== null && $viewerCompletedAt->gt($dueDate))
                    : $viewerHasLateProblem
            );

            $assignedStudentsList = [];
            $targetStudents = $allClassroomStudents;
            if (! $assignToAll) {
                $targetStudents = [];
                foreach ($assignment->assignedStudents as $stu) {
                    $entry = [
                        'id' => $stu->id,
                        'first_name' => $stu->first_name,
                        'last_name' => $stu->last_name,
                        'email' => $stu->email,
                    ];
                    $targetStudents[$stu->id] = $entry;
                    $assignedStudentsList[] = $entry;
                }
            }

            $completedStudentsCount = 0;
            $lateCompletedStudentsCount = 0;
            $studentsProgress = [];
            if ($profile->role === 'teacher') {
                foreach ($targetStudents as $sid => $stuInfo) {
                    $studentSubsByProblem = $acceptedTimesByStudentMap[$sid] ?? [];
                    $solvedProblemIds = [];
                    $lateProblemIds = [];
                    /** @var \Illuminate\Support\Carbon|null $latestFirstAcceptedAt */
                    $latestFirstAcceptedAt = null;

                    foreach ($assignment->problems as $p) {
                        $acceptedAt = $findFirstAcceptedSince(
                            $studentSubsByProblem[$p->id] ?? [],
                            $assignedAt
                        );
                        if ($acceptedAt !== null) {
                            $solvedProblemIds[] = $p->id;
                            if ($dueDate !== null && $acceptedAt->gt($dueDate)) {
                                $lateProblemIds[] = $p->id;
                            }
                            if ($latestFirstAcceptedAt === null || $acceptedAt->gt($latestFirstAcceptedAt)) {
                                $latestFirstAcceptedAt = $acceptedAt;
                            }
                        }
                    }

                    $solvedForStudent = count($solvedProblemIds);
                    $completed = $totalProblems > 0 && $solvedForStudent >= $totalProblems;
                    $completedAt = $completed ? $latestFirstAcceptedAt : null;
                    $submittedLate = $dueDate !== null && (
                        $completed
                            ? ($completedAt !== null && $completedAt->gt($dueDate))
                            : count($lateProblemIds) > 0
                    );

                    if ($completed) {
                        $completedStudentsCount++;
                        if ($submittedLate) {
                            $lateCompletedStudentsCount++;
                        }
                    }

                    $studentsProgress[] = [
                        'id' => $stuInfo['id'],
                        'first_name' => $stuInfo['first_name'],
                        'last_name' => $stuInfo['last_name'],
                        'email' => $stuInfo['email'],
                        'solved_count' => $solvedForStudent,
                        'total_problems' => $totalProblems,
                        'completed' => $completed,
                        'submitted_late' => $submittedLate,
                        'completed_at' => $completedAt?->toIso8601String(),
                        'solved_problem_ids' => $solvedProblemIds,
                        'late_problem_ids' => $lateProblemIds,
                    ];
                }

                usort($studentsProgress, function (array $a, array $b): int {
                    if ($a['completed'] !== $b['completed']) {
                        return $a['completed'] ? -1 : 1;
                    }
                    if ($a['completed'] && $a['submitted_late'] !== $b['submitted_late']) {
                        return $a['submitted_late'] ? 1 : -1;
                    }
                    if ($a['solved_count'] !== $b['solved_count']) {
                        return $b['solved_count'] <=> $a['solved_count'];
                    }
                    $nameA = trim(($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? ''));
                    $nameB = trim(($b['first_name'] ?? '') . ' ' . ($b['last_name'] ?? ''));

                    return strcmp($nameA, $nameB);
                });
            }

            $formatted[] = [
                'id' => $assignment->id,
                'classroom_id' => $assignment->classroom_id,
                'title' => $assignment->title,
                'description' => $assignment->description,
                'due_date' => $dueDate?->toIso8601String(),
                'is_overdue' => $isOverdue,
                'created_at' => $assignment->created_at?->toIso8601String(),
                'assign_to_all' => $assignToAll,
                'assigned_students' => $assignedStudentsList,
                'students_progress' => $studentsProgress,
                'problems' => $problemsList,
                'total_problems' => $totalProblems,
                'viewer_solved_count' => $viewerSolvedCount,
                'viewer_submitted_late' => $viewerSubmittedLate,
                'viewer_completed_at' => $viewerCompletedAt?->toIso8601String(),
                'completed_students_count' => $completedStudentsCount,
                'late_completed_students_count' => $lateCompletedStudentsCount,
                'students_count' => count($targetStudents),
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
            'assign_to_all' => ['sometimes', 'boolean'],
            'student_ids' => ['nullable', 'array'],
            'student_ids.*' => ['required', 'uuid'],
        ]);

        $validProblemIds = $this->filterAllowedProblems($classroom->id, $validated['problem_ids']);
        if (count($validProblemIds) === 0) {
            return response()->json([
                'message' => 'Selectează cel puțin o problemă validă din clasă sau din catalogul public.',
            ], 422);
        }

        $assignToAll = array_key_exists('assign_to_all', $validated)
            ? (bool) $validated['assign_to_all']
            : true;

        $validStudentIds = [];
        if (! $assignToAll) {
            $requestedStudentIds = $validated['student_ids'] ?? [];
            $validStudentIds = $this->filterEnrolledStudents($classroom, $requestedStudentIds);
            if (count($validStudentIds) === 0) {
                return response()->json([
                    'message' => 'Selectează cel puțin un elev din clasă sau bifează „Toți elevii din clasă”.',
                ], 422);
            }
        }

        $assignment = DB::transaction(function () use (
            $classroom,
            $validated,
            $validProblemIds,
            $assignToAll,
            $validStudentIds
        ): Assignment {
            /** @var Assignment $assignment */
            $assignment = Assignment::query()->create([
                'classroom_id' => $classroom->id,
                'title' => trim($validated['title']),
                'description' => isset($validated['description']) && trim($validated['description']) !== ''
                    ? trim($validated['description'])
                    : null,
                'due_date' => $validated['due_date'] ?? null,
                'assign_to_all' => $assignToAll,
            ]);

            $syncData = [];
            foreach (array_values($validProblemIds) as $idx => $pid) {
                $syncData[$pid] = ['order_index' => $idx];
            }
            $assignment->problems()->sync($syncData);

            if (! $assignToAll) {
                $assignment->assignedStudents()->sync($validStudentIds);
            }

            return $assignment->load([
                'problems:id,name,difficulty,is_public',
                'assignedStudents:id,first_name,last_name,email',
            ]);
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
            'assign_to_all' => ['sometimes', 'boolean'],
            'student_ids' => ['nullable', 'array'],
            'student_ids.*' => ['required', 'uuid'],
        ]);

        $assignToAll = array_key_exists('assign_to_all', $validated)
            ? (bool) $validated['assign_to_all']
            : (bool) ($assignment->assign_to_all ?? true);

        $validStudentIds = null;
        if (! $assignToAll && (array_key_exists('assign_to_all', $validated) || array_key_exists('student_ids', $validated))) {
            $validStudentIds = $this->filterEnrolledStudents($assignment->classroom, $validated['student_ids'] ?? []);
            if (count($validStudentIds) === 0) {
                return response()->json([
                    'message' => 'Selectează cel puțin un elev din clasă sau bifează „Toți elevii din clasă”.',
                ], 422);
            }
        }

        $updated = DB::transaction(function () use ($assignment, $validated, $assignToAll, $validStudentIds): Assignment {
            $assignment->fill([
                'title' => array_key_exists('title', $validated) ? trim($validated['title']) : $assignment->title,
                'description' => array_key_exists('description', $validated)
                    ? (trim((string) $validated['description']) !== '' ? trim((string) $validated['description']) : null)
                    : $assignment->description,
                'due_date' => array_key_exists('due_date', $validated) ? $validated['due_date'] : $assignment->due_date,
                'assign_to_all' => $assignToAll,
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

            if ($assignToAll) {
                $assignment->assignedStudents()->sync([]);
            } elseif ($validStudentIds !== null) {
                $assignment->assignedStudents()->sync($validStudentIds);
            }

            return $assignment->fresh([
                'problems:id,name,difficulty,is_public',
                'assignedStudents:id,first_name,last_name,email',
            ]);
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

    /**
     * @param  array<int, string>  $requestedIds
     * @return array<int, string>
     */
    private function filterEnrolledStudents(Classroom $classroom, array $requestedIds): array
    {
        $unique = array_values(array_unique($requestedIds));
        if (count($unique) === 0) {
            return [];
        }

        $enrolled = $classroom->students()
            ->whereIn('profiles.id', $unique)
            ->pluck('profiles.id')
            ->all();

        $enrolledMap = array_flip($enrolled);

        return array_values(array_filter($unique, fn (string $id) => isset($enrolledMap[$id])));
    }

    private function canViewClassroom(Profile $profile, Classroom $classroom): bool
    {
        if ($profile->role === 'teacher') {
            return $classroom->teacher_id === $profile->id;
        }

        return $classroom->students()->where('profiles.id', $profile->id)->exists();
    }
}
