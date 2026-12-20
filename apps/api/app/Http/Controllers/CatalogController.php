<?php

namespace App\Http\Controllers;

use App\Models\CurriculumGrade;
use App\Models\CurriculumLesson;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CatalogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $grades = CurriculumGrade::query()
            ->with([
                'chapters.lessons.problems:id,lesson_id,name,difficulty,concept_tags',
            ])
            ->orderBy('order_index')
            ->get();

        $publicProblemIds = [];
        foreach ($grades as $grade) {
            foreach ($grade->chapters as $chapter) {
                foreach ($chapter->lessons as $lesson) {
                    foreach ($lesson->problems as $problem) {
                        $publicProblemIds[] = $problem->id;
                    }
                }
            }
        }

        $solvedLookup = [];
        if (count($publicProblemIds) > 0) {
            $solvedIds = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->whereIn('problem_id', $publicProblemIds)
                ->distinct()
                ->pluck('problem_id')
                ->all();

            foreach ($solvedIds as $pid) {
                $solvedLookup[$pid] = true;
            }
        }

        $tree = [];
        foreach ($grades as $grade) {
            $chaptersOut = [];
            $gradeTotal = 0;
            $gradeSolved = 0;

            foreach ($grade->chapters as $chapter) {
                $lessonsOut = [];
                $chapterTotal = 0;
                $chapterSolved = 0;

                foreach ($chapter->lessons as $lesson) {
                    $lessonTotal = $lesson->problems->count();
                    $lessonSolved = 0;

                    foreach ($lesson->problems as $p) {
                        if (isset($solvedLookup[$p->id])) {
                            $lessonSolved++;
                        }
                    }

                    $chapterTotal += $lessonTotal;
                    $chapterSolved += $lessonSolved;

                    $lessonsOut[] = [
                        'id' => $lesson->id,
                        'slug' => $lesson->slug,
                        'title' => $lesson->title,
                        'concept_tags' => $lesson->concept_tags ?? [],
                        'problems_count' => $lessonTotal,
                        'solved_count' => $lessonSolved,
                    ];
                }

                $gradeTotal += $chapterTotal;
                $gradeSolved += $chapterSolved;

                $chaptersOut[] = [
                    'id' => $chapter->id,
                    'slug' => $chapter->slug,
                    'title' => $chapter->title,
                    'description' => $chapter->description,
                    'problems_count' => $chapterTotal,
                    'solved_count' => $chapterSolved,
                    'lessons' => $lessonsOut,
                ];
            }

            $tree[] = [
                'id' => $grade->id,
                'slug' => $grade->slug,
                'title' => $grade->title,
                'problems_count' => $gradeTotal,
                'solved_count' => $gradeSolved,
                'chapters' => $chaptersOut,
            ];
        }

        $payload = [
            'grades' => $tree,
        ];

        if ($request->boolean('include_problems')) {
            $problemsFlat = [];
            foreach ($grades as $grade) {
                foreach ($grade->chapters as $chapter) {
                    foreach ($chapter->lessons as $lesson) {
                        foreach ($lesson->problems as $p) {
                            $problemsFlat[] = [
                                'id' => $p->id,
                                'name' => $p->name,
                                'difficulty' => $p->difficulty,
                                'concept_tags' => $p->concept_tags ?? [],
                                'solved' => isset($solvedLookup[$p->id]),
                                'lesson' => [
                                    'slug' => $lesson->slug,
                                    'title' => $lesson->title,
                                    'chapter' => $chapter->title,
                                    'chapter_slug' => $chapter->slug,
                                    'grade' => $grade->title,
                                    'grade_slug' => $grade->slug,
                                ],
                            ];
                        }
                    }
                }
            }
            $payload['problems'] = $problemsFlat;
        }

        return response()->json($payload);
    }

    public function lesson(Request $request, string $slug): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        /** @var CurriculumLesson|null $lesson */
        $lesson = CurriculumLesson::query()
            ->with([
                'chapter.grade',
                'problems:id,lesson_id,name,difficulty,concept_tags,time_limit_ms,memory_limit_mb',
            ])
            ->where('slug', $slug)
            ->first();

        if (! $lesson) {
            return response()->json(['message' => 'Lecția nu a fost găsită.'], 404);
        }

        $problemIds = $lesson->problems->pluck('id')->all();
        $solvedLookup = [];
        if (count($problemIds) > 0) {
            $solvedIds = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->whereIn('problem_id', $problemIds)
                ->distinct()
                ->pluck('problem_id')
                ->all();

            foreach ($solvedIds as $pid) {
                $solvedLookup[$pid] = true;
            }
        }

        $problemsOut = [];
        foreach ($lesson->problems as $p) {
            $problemsOut[] = [
                'id' => $p->id,
                'name' => $p->name,
                'difficulty' => $p->difficulty,
                'concept_tags' => $p->concept_tags ?? [],
                'time_limit_ms' => $p->time_limit_ms,
                'memory_limit_mb' => $p->memory_limit_mb,
                'solved' => isset($solvedLookup[$p->id]),
            ];
        }

        return response()->json([
            'lesson' => [
                'id' => $lesson->id,
                'slug' => $lesson->slug,
                'title' => $lesson->title,
                'content_markdown' => $lesson->content_markdown,
                'concept_tags' => $lesson->concept_tags ?? [],
                'chapter' => $lesson->chapter ? [
                    'id' => $lesson->chapter->id,
                    'slug' => $lesson->chapter->slug,
                    'title' => $lesson->chapter->title,
                    'grade' => $lesson->chapter->grade ? [
                        'id' => $lesson->chapter->grade->id,
                        'slug' => $lesson->chapter->grade->slug,
                        'title' => $lesson->chapter->grade->title,
                    ] : null,
                ] : null,
            ],
            'problems' => $problemsOut,
        ]);
    }

    public function problems(Request $request): JsonResponse
    {
        /** @var Profile $profile */
        $profile = $request->attributes->get('profile');

        $query = Problem::query()
            ->with(['lesson.chapter.grade'])
            ->where('is_public', true);

        if ($difficulty = $request->query('difficulty')) {
            $query->where('difficulty', $difficulty);
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $likeOperator = DB::getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where('name', $likeOperator, "%{$search}%");
        }

        if ($gradeSlug = $request->query('grade')) {
            $query->whereHas('lesson.chapter.grade', fn ($q) => $q->where('slug', $gradeSlug));
        }

        if ($chapterSlug = $request->query('chapter')) {
            $query->whereHas('lesson.chapter', fn ($q) => $q->where('slug', $chapterSlug));
        }

        $problems = $query->orderBy('created_at')->get([
            'id',
            'lesson_id',
            'name',
            'difficulty',
            'concept_tags',
            'time_limit_ms',
            'memory_limit_mb',
        ]);

        $tagFilter = trim((string) $request->query('tag', ''));
        $filteredProblems = [];
        foreach ($problems as $p) {
            if ($tagFilter !== '' && ! in_array($tagFilter, $p->concept_tags ?? [], true)) {
                continue;
            }
            $filteredProblems[] = $p;
        }

        $problemIds = [];
        foreach ($filteredProblems as $p) {
            $problemIds[] = $p->id;
        }
        $solvedLookup = [];
        if (count($problemIds) > 0) {
            $solvedIds = Submission::query()
                ->where('student_id', $profile->id)
                ->where('status', 'accepted')
                ->whereIn('problem_id', $problemIds)
                ->distinct()
                ->pluck('problem_id')
                ->all();

            foreach ($solvedIds as $pid) {
                $solvedLookup[$pid] = true;
            }
        }

        $out = [];
        foreach ($filteredProblems as $p) {
            $out[] = [
                'id' => $p->id,
                'name' => $p->name,
                'difficulty' => $p->difficulty,
                'concept_tags' => $p->concept_tags ?? [],
                'solved' => isset($solvedLookup[$p->id]),
                'lesson' => $p->lesson ? [
                    'slug' => $p->lesson->slug,
                    'title' => $p->lesson->title,
                    'chapter' => $p->lesson->chapter?->title,
                    'chapter_slug' => $p->lesson->chapter?->slug,
                    'grade' => $p->lesson->chapter?->grade?->title,
                    'grade_slug' => $p->lesson->chapter?->grade?->slug,
                ] : null,
            ];
        }

        return response()->json([
            'problems' => $out,
        ]);
    }
}
