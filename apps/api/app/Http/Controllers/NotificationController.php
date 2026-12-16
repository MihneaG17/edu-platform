<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\Profile;
use App\Models\Submission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        if ($profile->role === 'teacher') {
            return response()->json([
                'unread_count' => 0,
                'notifications' => [],
            ]);
        }

        $classroomIds = $profile->enrolledClassrooms()->pluck('classrooms.id')->all();
        if (count($classroomIds) === 0) {
            return response()->json([
                'unread_count' => 0,
                'notifications' => [],
            ]);
        }

        $assignments = Assignment::query()
            ->with([
                'classroom:id,name',
                'problems:id',
            ])
            ->whereIn('classroom_id', $classroomIds)
            ->where(function ($q) use ($profile): void {
                $q->where('assign_to_all', true)
                    ->orWhereHas('assignedStudents', function ($sq) use ($profile): void {
                        $sq->where('profiles.id', $profile->id);
                    });
            })
            ->orderByDesc('created_at')
            ->limit(30)
            ->get();

        $allProblemIds = [];
        foreach ($assignments as $a) {
            foreach ($a->problems as $p) {
                $allProblemIds[$p->id] = true;
            }
        }

        $solvedLookup = [];
        if (count($allProblemIds) > 0) {
            $solvedIds = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->whereIn('problem_id', array_keys($allProblemIds))
                ->distinct()
                ->pluck('problem_id')
                ->all();

            foreach ($solvedIds as $pid) {
                $solvedLookup[$pid] = true;
            }
        }

        $notifications = [];
        $unreadCount = 0;

        foreach ($assignments as $assignment) {
            $totalProblems = $assignment->problems->count();
            $solvedCount = 0;
            foreach ($assignment->problems as $p) {
                if (isset($solvedLookup[$p->id])) {
                    $solvedCount++;
                }
            }

            $isCompleted = $totalProblems > 0 && $solvedCount >= $totalProblems;
            if (! $isCompleted) {
                $unreadCount++;
            }

            $notifications[] = [
                'id' => $assignment->id,
                'type' => 'assignment_assigned',
                'classroom_id' => $assignment->classroom_id,
                'classroom_name' => $assignment->classroom?->name ?? 'Clasă',
                'title' => $assignment->title,
                'due_date' => $assignment->due_date?->toIso8601String(),
                'is_overdue' => $assignment->due_date !== null && $assignment->due_date->isPast(),
                'created_at' => $assignment->created_at?->toIso8601String(),
                'total_problems' => $totalProblems,
                'solved_count' => $solvedCount,
                'is_completed' => $isCompleted,
            ];
        }

        return response()->json([
            'unread_count' => $unreadCount,
            'notifications' => $notifications,
        ]);
    }
}
