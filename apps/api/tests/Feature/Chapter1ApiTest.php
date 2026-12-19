<?php

namespace Tests\Feature;

use App\Jobs\IndexClassroomMaterialJob;
use App\Models\Classroom;
use App\Models\ClassroomMaterial;
use App\Models\CurriculumChapter;
use App\Models\CurriculumGrade;
use App\Models\CurriculumLesson;
use App\Models\Problem;
use App\Models\Profile;
use App\Services\CodeRunnerService;
use App\Services\EmbeddingService;
use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Mockery;
use Tests\TestCase;

class Chapter1ApiTest extends TestCase
{
    private const JWT_SECRET = 'test-supabase-jwt-secret-with-at-least-32-chars';

    private string $teacherId;
    private string $studentId;
    private Classroom $classroom;
    private Problem $publicProblem;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('supabase.jwt_secret', self::JWT_SECRET);

        $this->createTestSchema();
        $this->seedFixtures();
    }

    public function test_student_can_browse_public_catalog_and_run_python_quick_test(): void
    {
        $studentToken = $this->makeJwt($this->studentId);

        $this->withToken($studentToken)
            ->getJson('/api/catalog')
            ->assertOk()
            ->assertJsonPath('grades.0.slug', 'clasa-9')
            ->assertJsonPath('grades.0.problems_count', 1);

        $this->withToken($studentToken)
            ->getJson('/api/catalog/lessons/variabile-io')
            ->assertOk()
            ->assertJsonPath('lesson.slug', 'variabile-io')
            ->assertJsonCount(1, 'problems');

        // Student sees only public test cases on public problem
        $this->withToken($studentToken)
            ->getJson("/api/problems/{$this->publicProblem->id}")
            ->assertOk()
            ->assertJsonCount(1, 'problem.test_cases')
            ->assertJsonPath('problem.is_public', true);

        // Mock Python quick run on custom input (no submission persisted)
        $runnerMock = Mockery::mock(CodeRunnerService::class);
        $runnerMock->shouldReceive('runCustomInput')->once()->andReturn([
            'status' => 'ok',
            'execution_time_ms' => 18,
            'compiler_output' => null,
            'stdout' => '5',
            'stderr' => '',
        ]);
        $this->app->instance(CodeRunnerService::class, $runnerMock);

        $this->withToken($studentToken)
            ->postJson("/api/problems/{$this->publicProblem->id}/run", [
                'source_code' => 'print(sum(map(int, input().split())))',
                'coding_language' => 'python',
                'custom_input' => '2 3',
            ])
            ->assertOk()
            ->assertJsonPath('mode', 'custom')
            ->assertJsonPath('custom_result.stdout', '5');

        $this->assertDatabaseCount('submissions', 0);
    }

    public function test_first_accepted_submission_awards_xp_and_updates_streak_once(): void
    {
        Queue::fake();

        $runnerMock = Mockery::mock(CodeRunnerService::class);
        $runnerMock->shouldReceive('evaluate')->twice()->andReturn([
            'status' => 'accepted',
            'score' => 100,
            'max_score' => 100,
            'execution_time_ms' => 14,
            'memory_used_kb' => null,
            'compiler_output' => null,
            'results' => [],
        ]);
        $this->app->instance(CodeRunnerService::class, $runnerMock);

        $studentToken = $this->makeJwt($this->studentId);

        // First accepted on medium problem -> +100 XP, streak = 1
        $this->withToken($studentToken)
            ->postJson("/api/problems/{$this->publicProblem->id}/submissions", [
                'source_code' => 'print(5)',
                'coding_language' => 'python',
            ])
            ->assertCreated()
            ->assertJsonPath('gamification.xp_awarded', 100)
            ->assertJsonPath('gamification.total_xp', 100)
            ->assertJsonPath('gamification.current_streak', 1);

        // Second accepted on same problem -> +0 XP
        $this->withToken($studentToken)
            ->postJson("/api/problems/{$this->publicProblem->id}/submissions", [
                'source_code' => 'print(5)',
                'coding_language' => 'python',
            ])
            ->assertCreated()
            ->assertJsonPath('gamification.xp_awarded', 0)
            ->assertJsonPath('gamification.total_xp', 100);

        $profile = Profile::query()->find($this->studentId);
        $this->assertSame(100, (int) $profile?->xp_points);
        $this->assertSame(1, (int) $profile?->current_streak);
    }

    public function test_teacher_crud_for_problems_assignments_and_materials(): void
    {
        $teacherToken = $this->makeJwt($this->teacherId);
        $studentToken = $this->makeJwt($this->studentId);

        // Create custom problem with 3 dynamic test cases
        $created = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/problems", [
                'name' => 'Produsul cifrelor',
                'description' => 'Calculează produsul cifrelor lui n.',
                'difficulty' => 'easy',
                'test_cases' => [
                    ['input_data' => '23', 'expected_output' => '6', 'is_hidden' => false, 'points_weight' => 30],
                    ['input_data' => '15', 'expected_output' => '5', 'is_hidden' => true, 'points_weight' => 35],
                    ['input_data' => '99', 'expected_output' => '81', 'is_hidden' => true, 'points_weight' => 35],
                ],
            ])
            ->assertCreated();

        $customProblemId = (string) $created->json('problem.id');

        // Update problem
        $this->withToken($teacherToken)
            ->putJson("/api/problems/{$customProblemId}", [
                'name' => 'Produsul cifrelor (actualizat)',
                'description' => 'Descriere actualizată.',
                'difficulty' => 'medium',
                'test_cases' => [
                    ['input_data' => '23', 'expected_output' => '6', 'is_hidden' => false, 'points_weight' => 50],
                    ['input_data' => '99', 'expected_output' => '81', 'is_hidden' => true, 'points_weight' => 50],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('problem.name', 'Produsul cifrelor (actualizat)')
            ->assertJsonCount(2, 'problem.test_cases');

        // Create assignment mixing public catalog problem + custom classroom problem
        $assignmentRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema Săptămâna 1',
                'description' => 'Rezolvați ambele probleme.',
                'due_date' => now()->addDays(7)->toIso8601String(),
                'problem_ids' => [$this->publicProblem->id, $customProblemId],
            ])
            ->assertCreated();

        $assignmentId = (string) $assignmentRes->json('assignment.id');

        // Student lists assignments and sees 2 problems
        $this->withToken($studentToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonPath('assignments.0.total_problems', 2);

        // Teacher uploads study material -> chunked automatically
        $matRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/materials", [
                'title' => 'Curs C++ Vectori',
                'content_text' => str_repeat('Explicație vectori și indici. ', 40),
            ])
            ->assertCreated();

        $materialId = (string) $matRes->json('material.id');
        $this->assertGreaterThanOrEqual(2, (int) $matRes->json('indexing.chunks_created'));

        // Student can view materials but cannot delete
        $this->withToken($studentToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/materials")
            ->assertOk()
            ->assertJsonCount(1, 'materials');

        $this->withToken($studentToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}/materials/{$materialId}")
            ->assertForbidden();

        // Teacher deletes material, assignment, and custom problem
        $this->withToken($teacherToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}/materials/{$materialId}")
            ->assertOk();

        $this->withToken($teacherToken)
            ->deleteJson("/api/assignments/{$assignmentId}")
            ->assertOk();

        $this->withToken($teacherToken)
            ->deleteJson("/api/problems/{$customProblemId}")
            ->assertOk();
    }

    public function test_targeted_assignment_is_visible_only_to_selected_students(): void
    {
        $secondStudentId = (string) Str::uuid();
        DB::table('profiles')->insert([
            'id' => $secondStudentId,
            'first_name' => 'Elev',
            'last_name' => 'Doi',
            'email' => 'elev2@test.ro',
            'role' => 'student',
            'created_at' => now(),
        ]);
        $this->classroom->students()->attach($secondStudentId);

        $teacherToken = $this->makeJwt($this->teacherId);
        $student1Token = $this->makeJwt($this->studentId);
        $student2Token = $this->makeJwt($secondStudentId);

        // Assignment for ALL students
        $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema pentru toți',
                'problem_ids' => [$this->publicProblem->id],
                'assign_to_all' => true,
            ])
            ->assertCreated()
            ->assertJsonPath('assignment.assign_to_all', true);

        // Assignment targeted ONLY to student 1
        $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema de recuperare',
                'problem_ids' => [$this->publicProblem->id],
                'assign_to_all' => false,
                'student_ids' => [$this->studentId],
            ])
            ->assertCreated()
            ->assertJsonPath('assignment.assign_to_all', false)
            ->assertJsonCount(1, 'assignment.assigned_students');

        // Validation error when assign_to_all=false and no valid students selected
        $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema invalidă',
                'problem_ids' => [$this->publicProblem->id],
                'assign_to_all' => false,
                'student_ids' => [],
            ])
            ->assertStatus(422);

        // Student 1 sees both assignments
        $this->withToken($student1Token)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonCount(2, 'assignments');

        // Student 2 sees ONLY the "assign_to_all" assignment
        $this->withToken($student2Token)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonCount(1, 'assignments')
            ->assertJsonPath('assignments.0.title', 'Tema pentru toți');

        // Teacher sees both with accurate target student counts (2 vs 1)
        $teacherList = $this->withToken($teacherToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->json('assignments');

        $countsByTitle = [];
        foreach ($teacherList as $item) {
            $countsByTitle[$item['title']] = $item['students_count'];
        }
        $this->assertSame(2, $countsByTitle['Tema pentru toți']);
        $this->assertSame(1, $countsByTitle['Tema de recuperare']);

        // Dashboard classrooms endpoint returns accurate pending_assignments_count per student
        $this->withToken($student1Token)
            ->getJson('/api/classrooms')
            ->assertOk()
            ->assertJsonPath('classrooms.0.pending_assignments_count', 2);

        $this->withToken($student2Token)
            ->getJson('/api/classrooms')
            ->assertOk()
            ->assertJsonPath('classrooms.0.pending_assignments_count', 1);

        // Notifications endpoint returns targeted & class-wide assignments accurately
        $this->withToken($student1Token)
            ->getJson('/api/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 2)
            ->assertJsonCount(2, 'notifications');

        $this->withToken($student2Token)
            ->getJson('/api/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 1)
            ->assertJsonCount(1, 'notifications')
            ->assertJsonPath('notifications.0.title', 'Tema pentru toți');
    }

    public function test_teacher_can_upload_pdf_material_with_async_rag_indexing_and_filter_catalog(): void
    {
        Queue::fake();

        $teacherToken = $this->makeJwt($this->teacherId);
        $studentToken = $this->makeJwt($this->studentId);

        // Catalog problems endpoint includes grade_slug & chapter_slug and filters accurately
        $this->withToken($studentToken)
            ->getJson('/api/catalog/problems?grade=clasa-9&chapter=baze&difficulty=medium&tag=io&search=Suma')
            ->assertOk()
            ->assertJsonCount(1, 'problems')
            ->assertJsonPath('problems.0.lesson.grade_slug', 'clasa-9')
            ->assertJsonPath('problems.0.lesson.chapter_slug', 'baze');

        $this->withToken($studentToken)
            ->getJson('/api/catalog/problems?difficulty=hard')
            ->assertOk()
            ->assertJsonCount(0, 'problems');

        // Minimal valid PDF containing extractable text
        $pdfBytes = $this->buildMinimalPdf('Cautarea binara are complexitate O(log n) pe vectori sortati.');
        $pdfFile = UploadedFile::fake()->createWithContent('cautare-binara.pdf', $pdfBytes);

        $uploadRes = $this->withToken($teacherToken)
            ->post("/api/classrooms/{$this->classroom->id}/materials", [
                'title' => 'Curs PDF Căutare Binară',
                'file' => $pdfFile,
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('indexing.mode', 'async')
            ->assertJsonPath('indexing.queued', true);

        $materialId = (string) $uploadRes->json('material.id');
        $this->assertStringContainsString('Cautarea binara', (string) $uploadRes->json('material.content_text'));

        Queue::assertPushed(
            IndexClassroomMaterialJob::class,
            fn (IndexClassroomMaterialJob $job) => $job->materialId === $materialId
        );

        // Execute the queued job directly and verify chunks are created
        $job = new IndexClassroomMaterialJob($materialId);
        $job->handle(app(EmbeddingService::class));

        $material = ClassroomMaterial::query()->withCount('chunks')->find($materialId);
        $this->assertNotNull($material);
        $this->assertGreaterThanOrEqual(1, (int) $material->chunks_count);
    }

    public function test_teacher_can_delete_classroom_and_cascade_classroom_data(): void
    {
        $teacherToken = $this->makeJwt($this->teacherId);
        $studentToken = $this->makeJwt($this->studentId);

        $otherTeacherId = (string) Str::uuid();
        DB::table('profiles')->insert([
            'id' => $otherTeacherId,
            'first_name' => 'Alt',
            'last_name' => 'Prof',
            'email' => 'altprof@test.ro',
            'role' => 'teacher',
            'created_at' => now(),
        ]);
        $otherTeacherToken = $this->makeJwt($otherTeacherId);

        // Create custom problem, assignment (mixing public + custom), and study material in the classroom
        $customProblem = $this->classroom->problems()->create([
            'name' => 'Problemă custom clasă',
            'description' => 'Descriere problemă.',
            'difficulty' => 'easy',
            'is_public' => false,
        ]);

        $assignmentRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema clasei',
                'problem_ids' => [$this->publicProblem->id, $customProblem->id],
            ])
            ->assertCreated();
        $assignmentId = (string) $assignmentRes->json('assignment.id');

        $materialRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/materials", [
                'title' => 'Material clasă',
                'content_text' => 'Conținut teoretic pentru elevi.',
            ])
            ->assertCreated();
        $materialId = (string) $materialRes->json('material.id');

        // Student and another teacher cannot delete the classroom
        $this->withToken($studentToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}")
            ->assertForbidden();

        $this->withToken($otherTeacherToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}")
            ->assertForbidden();

        // Owner teacher deletes the classroom
        $this->withToken($teacherToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}")
            ->assertOk();

        // Classroom, enrollments, assignments, custom problems, and materials are deleted
        $this->assertDatabaseMissing('classrooms', ['id' => $this->classroom->id]);
        $this->assertDatabaseMissing('classroom_students', ['classroom_id' => $this->classroom->id]);
        $this->assertDatabaseMissing('assignments', ['id' => $assignmentId]);
        $this->assertDatabaseMissing('assignment_problems', ['assignment_id' => $assignmentId]);
        $this->assertDatabaseMissing('problems', ['id' => $customProblem->id]);
        $this->assertDatabaseMissing('classroom_materials', ['id' => $materialId]);
        $this->assertDatabaseMissing('classroom_material_chunks', ['material_id' => $materialId]);

        // Student profiles and public catalog problems remain intact
        $this->assertDatabaseHas('profiles', ['id' => $this->studentId]);
        $this->assertDatabaseHas('problems', ['id' => $this->publicProblem->id, 'is_public' => true]);
    }

    public function test_teacher_can_remove_individual_student_from_classroom(): void
    {
        $teacherToken = $this->makeJwt($this->teacherId);
        $studentToken = $this->makeJwt($this->studentId);

        // Assign a targeted assignment to this student
        $assignmentRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema individuală',
                'problem_ids' => [$this->publicProblem->id],
                'assign_to_all' => false,
                'student_ids' => [$this->studentId],
            ])
            ->assertCreated();
        $assignmentId = (string) $assignmentRes->json('assignment.id');

        // Student cannot remove themselves via teacher endpoint
        $this->withToken($studentToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentId}")
            ->assertForbidden();

        // Owner teacher removes the student
        $this->withToken($teacherToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentId}")
            ->assertOk();

        // Student is detached from classroom and targeted assignments, while profile stays intact
        $this->assertDatabaseMissing('classroom_students', [
            'classroom_id' => $this->classroom->id,
            'student_id' => $this->studentId,
        ]);
        $this->assertDatabaseMissing('assignment_students', [
            'assignment_id' => $assignmentId,
            'student_id' => $this->studentId,
        ]);
        $this->assertDatabaseHas('profiles', ['id' => $this->studentId]);

        // Removing again returns 404
        $this->withToken($teacherToken)
            ->deleteJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentId}")
            ->assertNotFound();
    }

    public function test_assignment_marks_students_who_complete_after_due_date_as_late(): void
    {
        $secondStudentId = (string) Str::uuid();
        $thirdStudentId = (string) Str::uuid();
        DB::table('profiles')->insert([
            [
                'id' => $secondStudentId,
                'first_name' => 'Elev',
                'last_name' => 'Intarziat',
                'email' => 'late@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
            [
                'id' => $thirdStudentId,
                'first_name' => 'Elev',
                'last_name' => 'Anterior',
                'email' => 'old@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
        ]);
        $this->classroom->students()->attach([$secondStudentId, $thirdStudentId]);

        $teacherToken = $this->makeJwt($this->teacherId);
        $onTimeToken = $this->makeJwt($this->studentId);
        $lateToken = $this->makeJwt($secondStudentId);
        $oldOnlyToken = $this->makeJwt($thirdStudentId);

        $dueDate = now()->subDay();

        $assignmentRes = $this->withToken($teacherToken)
            ->postJson("/api/classrooms/{$this->classroom->id}/assignments", [
                'title' => 'Tema cu deadline depășit',
                'due_date' => $dueDate->toIso8601String(),
                'problem_ids' => [$this->publicProblem->id],
            ])
            ->assertCreated();
        $assignmentId = (string) $assignmentRes->json('assignment.id');

        // Backdate assignment creation to 3 days ago
        DB::table('assignments')
            ->where('id', $assignmentId)
            ->update(['created_at' => now()->subDays(3)]);

        // Student 3 solved the public problem 5 days ago (BEFORE assignment was created) -> must NOT count!
        DB::table('submissions')->insert([
            'id' => (string) Str::uuid(),
            'problem_id' => $this->publicProblem->id,
            'student_id' => $thirdStudentId,
            'source_code' => 'print(5)',
            'coding_language' => 'python',
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDays(5),
        ]);

        // Student 1 solved 2 days ago (AFTER assignment created & BEFORE due_date -> on time)
        DB::table('submissions')->insert([
            'id' => (string) Str::uuid(),
            'problem_id' => $this->publicProblem->id,
            'student_id' => $this->studentId,
            'source_code' => 'print(5)',
            'coding_language' => 'python',
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDays(2),
        ]);

        // Student 2 solved today (AFTER due_date -> late)
        DB::table('submissions')->insert([
            'id' => (string) Str::uuid(),
            'problem_id' => $this->publicProblem->id,
            'student_id' => $secondStudentId,
            'source_code' => 'print(5)',
            'coding_language' => 'python',
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now(),
        ]);

        // Teacher sees 2 completed (Student 1 on-time, Student 2 late) and Student 3 NOT completed
        $teacherRes = $this->withToken($teacherToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonPath('assignments.0.completed_students_count', 2)
            ->assertJsonPath('assignments.0.late_completed_students_count', 1);

        $progressById = [];
        foreach ($teacherRes->json('assignments.0.students_progress') as $item) {
            $progressById[$item['id']] = $item;
        }
        $this->assertTrue($progressById[$this->studentId]['completed']);
        $this->assertFalse($progressById[$this->studentId]['submitted_late']);
        $this->assertTrue($progressById[$secondStudentId]['completed']);
        $this->assertTrue($progressById[$secondStudentId]['submitted_late']);
        $this->assertFalse($progressById[$thirdStudentId]['completed']);
        $this->assertSame(0, $progressById[$thirdStudentId]['solved_count']);

        // Student 1 sees on-time completion
        $this->withToken($onTimeToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonPath('assignments.0.viewer_solved_count', 1)
            ->assertJsonPath('assignments.0.viewer_submitted_late', false)
            ->assertJsonPath('assignments.0.problems.0.solved_late', false);

        // Student 2 sees late completion
        $this->withToken($lateToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonPath('assignments.0.viewer_solved_count', 1)
            ->assertJsonPath('assignments.0.viewer_submitted_late', true)
            ->assertJsonPath('assignments.0.problems.0.solved_late', true);

        // Student 3 (who only solved before the assignment existed) still sees 0/1 solved & 1 unread notification
        $this->withToken($oldOnlyToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/assignments")
            ->assertOk()
            ->assertJsonPath('assignments.0.viewer_solved_count', 0)
            ->assertJsonPath('assignments.0.problems.0.solved', false);

        $this->withToken($oldOnlyToken)
            ->getJson('/api/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 1)
            ->assertJsonPath('notifications.0.is_completed', false);
    }

    private function buildMinimalPdf(string $text): string
    {
        $escaped = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $text);
        $stream = "BT\n/F1 12 Tf\n72 720 Td\n({$escaped}) Tj\nET\n";
        $streamLen = strlen($stream);

        $objects = [
            1 => "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
            2 => "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
            3 => "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
            4 => "4 0 obj\n<< /Length {$streamLen} >>\nstream\n{$stream}endstream\nendobj\n",
            5 => "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        ];

        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $num => $body) {
            $offsets[$num] = strlen($pdf);
            $pdf .= $body;
        }

        $xrefOffset = strlen($pdf);
        $pdf .= "xref\n0 " . (count($objects) + 1) . "\n";
        $pdf .= "0000000000 65535 f \n";
        foreach ($objects as $num => $_) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$num]);
        }
        $pdf .= "trailer\n<< /Size " . (count($objects) + 1) . " /Root 1 0 R >>\nstartxref\n{$xrefOffset}\n%%EOF\n";

        return $pdf;
    }

    private function makeJwt(string $userId): string
    {
        return JWT::encode([
            'sub' => $userId,
            'role' => 'authenticated',
            'exp' => time() + 3600,
        ], self::JWT_SECRET, 'HS256');
    }

    private function createTestSchema(): void
    {
        foreach ([
            'assignment_students',
            'assignment_problems',
            'assignments',
            'classroom_material_chunks',
            'classroom_materials',
            'ai_session_analyses',
            'tutor_messages',
            'tutor_sessions',
            'submissions',
            'test_cases',
            'problems',
            'curriculum_lessons',
            'curriculum_chapters',
            'curriculum_grades',
            'classroom_students',
            'classrooms',
            'profiles',
        ] as $tbl) {
            Schema::dropIfExists($tbl);
        }

        Schema::create('profiles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('email')->nullable();
            $table->string('role');
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
            $table->date('last_active_date')->nullable();
            $table->string('preferred_language')->default('cpp');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classrooms', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('teacher_id');
            $table->string('name');
            $table->string('invite_code')->unique();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classroom_students', function (Blueprint $table): void {
            $table->uuid('classroom_id');
            $table->uuid('student_id');
            $table->timestamp('joined_at')->nullable();
            $table->primary(['classroom_id', 'student_id']);
        });

        Schema::create('curriculum_grades', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('slug')->unique();
            $table->string('title');
            $table->integer('order_index')->default(0);
        });

        Schema::create('curriculum_chapters', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('grade_id');
            $table->string('slug')->unique();
            $table->string('title');
            $table->text('description')->nullable();
            $table->integer('order_index')->default(0);
        });

        Schema::create('curriculum_lessons', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('chapter_id');
            $table->string('slug')->unique();
            $table->string('title');
            $table->text('content_markdown');
            $table->text('concept_tags')->nullable();
            $table->integer('order_index')->default(0);
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('problems', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id')->nullable();
            $table->uuid('lesson_id')->nullable();
            $table->boolean('is_public')->default(false);
            $table->string('name');
            $table->text('description');
            $table->string('difficulty');
            $table->integer('time_limit_ms')->default(1000);
            $table->integer('memory_limit_mb')->default(64);
            $table->text('concept_tags')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('test_cases', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->text('input_data');
            $table->text('expected_output');
            $table->boolean('is_hidden')->default(true);
            $table->integer('points_weight')->default(10);
        });

        Schema::create('submissions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->uuid('student_id');
            $table->text('source_code');
            $table->string('coding_language');
            $table->string('status');
            $table->integer('score')->default(0);
            $table->integer('execution_time_ms')->nullable();
            $table->integer('memory_used_kb')->nullable();
            $table->json('telemetry')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('tutor_sessions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->uuid('student_id');
            $table->uuid('submission_id')->nullable();
            $table->integer('hints_given_count')->default(0);
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('tutor_messages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('session_id');
            $table->string('sender');
            $table->text('content');
            $table->integer('hint_level')->nullable();
            $table->text('code_snapshot')->nullable();
            $table->text('error_context')->nullable();
            $table->boolean('helpful')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('ai_session_analyses', function (Blueprint $table): void {
            $table->uuid('submission_id')->primary();
            $table->string('status')->default('completed');
            $table->text('teacher_summary')->nullable();
            $table->text('weaknesses')->nullable();
            $table->string('independence_level')->nullable();
            $table->boolean('self_correction_observed')->default(false);
            $table->string('error_pattern')->nullable();
            $table->text('recommended_focus')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->timestamp('updated_at')->nullable();
        });

        Schema::create('classroom_materials', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id');
            $table->string('title');
            $table->text('content_text');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classroom_material_chunks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('material_id');
            $table->integer('chunk_index');
            $table->text('chunk_text');
        });

        Schema::create('assignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id');
            $table->string('title');
            $table->text('description')->nullable();
            $table->timestamp('due_date')->nullable();
            $table->boolean('assign_to_all')->default(true);
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('assignment_students', function (Blueprint $table): void {
            $table->uuid('assignment_id');
            $table->uuid('student_id');
            $table->primary(['assignment_id', 'student_id']);
        });

        Schema::create('assignment_problems', function (Blueprint $table): void {
            $table->uuid('assignment_id');
            $table->uuid('problem_id');
            $table->integer('order_index')->default(0);
            $table->primary(['assignment_id', 'problem_id']);
        });
    }

    private function seedFixtures(): void
    {
        $this->teacherId = (string) Str::uuid();
        $this->studentId = (string) Str::uuid();

        DB::table('profiles')->insert([
            [
                'id' => $this->teacherId,
                'first_name' => 'Prof',
                'last_name' => 'Test',
                'email' => 'prof@test.ro',
                'role' => 'teacher',
                'created_at' => now(),
            ],
            [
                'id' => $this->studentId,
                'first_name' => 'Elev',
                'last_name' => 'Test',
                'email' => 'elev@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
        ]);

        $this->classroom = Classroom::query()->create([
            'teacher_id' => $this->teacherId,
            'name' => 'Clasa X-A',
            'invite_code' => 'CH1100',
        ]);
        $this->classroom->students()->attach($this->studentId);

        $grade = CurriculumGrade::query()->create([
            'slug' => 'clasa-9',
            'title' => 'Clasa a IX-a',
            'order_index' => 1,
        ]);

        $chapter = CurriculumChapter::query()->create([
            'grade_id' => $grade->id,
            'slug' => 'baze',
            'title' => 'Elemente de bază',
            'order_index' => 1,
        ]);

        $lesson = CurriculumLesson::query()->create([
            'chapter_id' => $chapter->id,
            'slug' => 'variabile-io',
            'title' => 'Variabile și I/O',
            'content_markdown' => '# Lecție test',
            'concept_tags' => ['io'],
            'order_index' => 1,
        ]);

        $this->publicProblem = Problem::query()->create([
            'classroom_id' => null,
            'lesson_id' => $lesson->id,
            'is_public' => true,
            'name' => 'Suma publică',
            'description' => 'Afișează suma a + b.',
            'difficulty' => 'medium',
            'concept_tags' => ['io'],
        ]);

        $this->publicProblem->testCases()->createMany([
            ['input_data' => '2 3', 'expected_output' => '5', 'is_hidden' => false, 'points_weight' => 50],
            ['input_data' => '10 20', 'expected_output' => '30', 'is_hidden' => true, 'points_weight' => 50],
        ]);
    }
}
