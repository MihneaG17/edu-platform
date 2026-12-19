<?php

namespace Tests\Feature;

use App\Models\AiSessionAnalysis;
use App\Models\Assignment;
use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Submission;
use App\Models\TutorSession;
use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class AnalyticsApiTest extends TestCase
{
    private const JWT_SECRET = 'test-supabase-jwt-secret-with-at-least-32-chars';

    private string $ownerTeacherId;
    private string $otherTeacherId;
    private string $studentOneId;
    private string $studentTwoId;
    private Classroom $classroom;
    private Problem $problemOne;
    private Problem $problemTwo;
    private Submission $analyzedSubmission;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('supabase.jwt_secret', self::JWT_SECRET);

        $this->createTestSchema();
        $this->seedFixtures();
    }

    public function test_owner_teacher_receives_accurate_classroom_analytics_aggregations(): void
    {
        $response = $this->withToken($this->makeJwt($this->ownerTeacherId))
            ->getJson("/api/classrooms/{$this->classroom->id}/analytics");

        $response->assertOk()
            ->assertJsonPath('classroom.id', $this->classroom->id)
            ->assertJsonPath('kpis.students_count', 2)
            ->assertJsonPath('kpis.active_students_count', 2)
            ->assertJsonPath('kpis.problems_count', 2)
            ->assertJsonPath('kpis.total_submissions', 4)
            ->assertJsonPath('kpis.acceptance_rate', 50)
            ->assertJsonPath('kpis.completed_analyses_count', 2)
            ->assertJsonPath('kpis.self_correction_rate', 50)
            ->assertJsonPath('top_weaknesses.0.weakness', 'conditii_limita')
            ->assertJsonPath('top_weaknesses.0.affected_students_count', 2)
            ->assertJsonPath('top_weaknesses.0.affected_percentage', 100)
            ->assertJsonPath('top_weaknesses.1.weakness', 'sintaxa_cpp')
            ->assertJsonPath('top_weaknesses.1.affected_students_count', 1)
            ->assertJsonPath('top_weaknesses.1.affected_percentage', 50)
            ->assertJsonCount(2, 'matrix.problems')
            ->assertJsonCount(2, 'matrix.rows')
            ->assertJsonCount(2, 'problem_stats');

        // Student 2 has low independence and 0% avg score -> must appear in students_at_risk
        $atRiskIds = collect($response->json('students_at_risk'))->pluck('id')->all();
        $this->assertContains($this->studentTwoId, $atRiskIds);
        $this->assertNotContains($this->studentOneId, $atRiskIds);
    }

    public function test_owner_teacher_can_fetch_student_report_and_submission_analysis(): void
    {
        $reportResponse = $this->withToken($this->makeJwt($this->ownerTeacherId))
            ->getJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentOneId}/report");

        $reportResponse->assertOk()
            ->assertJsonPath('student.id', $this->studentOneId)
            ->assertJsonPath('summary.solved_problems', 2)
            ->assertJsonPath('summary.total_problems', 2)
            ->assertJsonPath('summary.total_hints_used', 2)
            ->assertJsonPath('weaknesses.0.weakness', 'conditii_limita')
            ->assertJsonCount(1, 'recent_analyses');

        $analysisResponse = $this->withToken($this->makeJwt($this->ownerTeacherId))
            ->getJson("/api/submissions/{$this->analyzedSubmission->id}/analysis");

        $analysisResponse->assertOk()
            ->assertJsonPath('submission.id', $this->analyzedSubmission->id)
            ->assertJsonPath('problem.id', $this->problemOne->id)
            ->assertJsonPath('student.id', $this->studentOneId)
            ->assertJsonPath('analysis.status', 'completed')
            ->assertJsonPath('analysis.independence_level', 'medium')
            ->assertJsonPath('analysis.self_correction_observed', true)
            ->assertJsonCount(2, 'tutor_messages');
    }

    public function test_student_receives_403_on_all_analytics_endpoints(): void
    {
        $studentToken = $this->makeJwt($this->studentOneId);

        $this->withToken($studentToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/analytics")
            ->assertForbidden();

        $this->withToken($studentToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentOneId}/report")
            ->assertForbidden();

        $this->withToken($studentToken)
            ->getJson("/api/submissions/{$this->analyzedSubmission->id}/analysis")
            ->assertForbidden();
    }

    public function test_other_teacher_receives_403_on_all_analytics_endpoints(): void
    {
        $otherTeacherToken = $this->makeJwt($this->otherTeacherId);

        $this->withToken($otherTeacherToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/analytics")
            ->assertForbidden();

        $this->withToken($otherTeacherToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentOneId}/report")
            ->assertForbidden();

        $this->withToken($otherTeacherToken)
            ->getJson("/api/submissions/{$this->analyzedSubmission->id}/analysis")
            ->assertForbidden();
    }

    public function test_analytics_includes_assigned_catalog_problems_and_supports_assignment_filtering(): void
    {
        // Create a public catalog problem (classroom_id = null, is_public = true)
        $catalogProblem = Problem::query()->create([
            'classroom_id' => null,
            'is_public' => true,
            'name' => 'Palindrom din Catalog',
            'description' => 'Verifică dacă numărul este palindrom.',
            'difficulty' => 'easy',
            'concept_tags' => ['bucle'],
        ]);
        $catalogProblem->testCases()->create([
            'input_data' => '121',
            'expected_output' => 'DA',
            'is_hidden' => false,
            'points_weight' => 100,
        ]);

        // Create an assignment 3 days ago with deadline 1 day ago containing the catalog problem
        $assignment = Assignment::query()->create([
            'classroom_id' => $this->classroom->id,
            'title' => 'Tema Catalog #1',
            'due_date' => now()->subDay(),
            'assign_to_all' => true,
        ]);
        DB::table('assignments')
            ->where('id', $assignment->id)
            ->update(['created_at' => now()->subDays(3)]);
        $assignment->problems()->attach($catalogProblem->id, ['order_index' => 0]);

        // Pre-assignment submission (5 days ago) by Student 1 -> must NOT be counted
        DB::table('submissions')->insert([
            'id' => (string) Str::uuid(),
            'problem_id' => $catalogProblem->id,
            'student_id' => $this->studentOneId,
            'source_code' => 'old code',
            'coding_language' => 'cpp',
            'status' => 'wrong_answer',
            'score' => 0,
            'created_at' => now()->subDays(5),
        ]);

        // Student 1 solved on time (2 days ago) with AI analysis
        $onTimeSubId = (string) Str::uuid();
        DB::table('submissions')->insert([
            'id' => $onTimeSubId,
            'problem_id' => $catalogProblem->id,
            'student_id' => $this->studentOneId,
            'source_code' => 'int main() { return 0; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDays(2),
        ]);

        // Student 2 solved late (today) with AI analysis
        $lateSubId = (string) Str::uuid();
        DB::table('submissions')->insert([
            'id' => $lateSubId,
            'problem_id' => $catalogProblem->id,
            'student_id' => $this->studentTwoId,
            'source_code' => 'int main() { return 0; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now(),
        ]);

        AiSessionAnalysis::query()->create([
            'submission_id' => $lateSubId,
            'status' => 'completed',
            'teacher_summary' => 'A rezolvat după termen cu o mică ezitare pe oglindit.',
            'weaknesses' => ['bucle_infinite'],
            'independence_level' => 'medium',
            'self_correction_observed' => true,
            'error_pattern' => 'logic_edge_cases',
            'recommended_focus' => 'Recapitulare condiții de oprire while.',
        ]);

        $ownerToken = $this->makeJwt($this->ownerTeacherId);
        $otherToken = $this->makeJwt($this->otherTeacherId);

        // 1. All-classroom analytics includes the catalog problem (now 3 problems total) + assignment_stats
        $allRes = $this->withToken($ownerToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/analytics")
            ->assertOk()
            ->assertJsonPath('scope', 'all')
            ->assertJsonPath('kpis.problems_count', 3)
            ->assertJsonCount(1, 'assignment_stats')
            ->assertJsonPath('assignment_stats.0.id', $assignment->id)
            ->assertJsonPath('assignment_stats.0.on_time_count', 1)
            ->assertJsonPath('assignment_stats.0.late_count', 1)
            ->assertJsonPath('assignment_stats.0.completion_rate', 100)
            ->assertJsonPath('assignment_stats.0.top_weaknesses.0', 'bucle_infinite');

        // 2. Filtering by ?assignment_id scopes KPIs, weaknesses, and matrix strictly to the assignment
        $scopedRes = $this->withToken($ownerToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/analytics?assignment_id={$assignment->id}")
            ->assertOk()
            ->assertJsonPath('scope', 'assignment')
            ->assertJsonPath('selected_assignment.id', $assignment->id)
            ->assertJsonPath('kpis.problems_count', 1)
            ->assertJsonPath('kpis.total_submissions', 2) // pre-assignment submission excluded!
            ->assertJsonPath('kpis.acceptance_rate', 100)
            ->assertJsonPath('top_weaknesses.0.weakness', 'bucle_infinite')
            ->assertJsonCount(1, 'matrix.problems')
            ->assertJsonPath('matrix.problems.0.is_public', true);

        $rowsByStudent = [];
        foreach ($scopedRes->json('matrix.rows') as $row) {
            $rowsByStudent[$row['student']['id']] = $row;
        }
        $this->assertSame('on_time', $rowsByStudent[$this->studentOneId]['assignment_status']);
        $this->assertFalse($rowsByStudent[$this->studentOneId]['cells'][0]['submitted_late']);
        $this->assertSame('late', $rowsByStudent[$this->studentTwoId]['assignment_status']);
        $this->assertTrue($rowsByStudent[$this->studentTwoId]['cells'][0]['submitted_late']);

        // 3. Owner teacher can open submissionAnalysis for an assigned public catalog problem; other teacher gets 403
        $this->withToken($ownerToken)
            ->getJson("/api/submissions/{$lateSubId}/analysis")
            ->assertOk()
            ->assertJsonPath('submission.id', $lateSubId)
            ->assertJsonPath('problem.id', $catalogProblem->id)
            ->assertJsonPath('analysis.weaknesses.0', 'bucle_infinite');

        $this->withToken($otherToken)
            ->getJson("/api/submissions/{$lateSubId}/analysis")
            ->assertForbidden();

        // 4. Student report also includes the assigned catalog problem
        $this->withToken($ownerToken)
            ->getJson("/api/classrooms/{$this->classroom->id}/students/{$this->studentTwoId}/report")
            ->assertOk()
            ->assertJsonPath('summary.total_problems', 3);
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
        Schema::dropIfExists('assignment_students');
        Schema::dropIfExists('assignment_problems');
        Schema::dropIfExists('assignments');
        Schema::dropIfExists('ai_session_analyses');
        Schema::dropIfExists('tutor_messages');
        Schema::dropIfExists('tutor_sessions');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('test_cases');
        Schema::dropIfExists('problems');
        Schema::dropIfExists('classroom_students');
        Schema::dropIfExists('classrooms');
        Schema::dropIfExists('profiles');

        Schema::create('profiles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('email')->nullable();
            $table->string('role');
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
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

        Schema::create('problems', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id')->nullable();
            $table->boolean('is_public')->default(false);
            $table->string('name');
            $table->text('description');
            $table->string('difficulty');
            $table->integer('time_limit_ms')->default(1000);
            $table->integer('memory_limit_mb')->default(64);
            $table->text('concept_tags')->nullable();
            $table->timestamp('created_at')->nullable();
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

        Schema::create('assignment_problems', function (Blueprint $table): void {
            $table->uuid('assignment_id');
            $table->uuid('problem_id');
            $table->integer('order_index')->default(0);
            $table->primary(['assignment_id', 'problem_id']);
        });

        Schema::create('assignment_students', function (Blueprint $table): void {
            $table->uuid('assignment_id');
            $table->uuid('student_id');
            $table->primary(['assignment_id', 'student_id']);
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
    }

    private function seedFixtures(): void
    {
        $this->ownerTeacherId = (string) Str::uuid();
        $this->otherTeacherId = (string) Str::uuid();
        $this->studentOneId = (string) Str::uuid();
        $this->studentTwoId = (string) Str::uuid();

        DB::table('profiles')->insert([
            [
                'id' => $this->ownerTeacherId,
                'first_name' => 'Prof',
                'last_name' => 'Proprietar',
                'email' => 'owner@test.ro',
                'role' => 'teacher',
                'created_at' => now(),
            ],
            [
                'id' => $this->otherTeacherId,
                'first_name' => 'Alt',
                'last_name' => 'Profesor',
                'email' => 'other@test.ro',
                'role' => 'teacher',
                'created_at' => now(),
            ],
            [
                'id' => $this->studentOneId,
                'first_name' => 'Ana',
                'last_name' => 'Popescu',
                'email' => 'ana@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
            [
                'id' => $this->studentTwoId,
                'first_name' => 'Ion',
                'last_name' => 'Ionescu',
                'email' => 'ion@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
        ]);

        $this->classroom = Classroom::create([
            'teacher_id' => $this->ownerTeacherId,
            'name' => 'Algoritmică XI-B',
            'invite_code' => 'ANL123',
        ]);

        $this->classroom->students()->attach([$this->studentOneId, $this->studentTwoId]);

        $this->problemOne = $this->classroom->problems()->create([
            'name' => 'Maximul din vector',
            'description' => 'Găsește elementul maxim.',
            'difficulty' => 'easy',
            'concept_tags' => ['vectori', 'conditii_limita'],
        ]);
        $this->problemOne->testCases()->create([
            'input_data' => '3\n1 5 2',
            'expected_output' => '5',
            'is_hidden' => false,
            'points_weight' => 100,
        ]);

        $this->problemTwo = $this->classroom->problems()->create([
            'name' => 'Numere prime',
            'description' => 'Verifică primalitatea.',
            'difficulty' => 'medium',
            'concept_tags' => ['divizibilitate'],
        ]);
        $this->problemTwo->testCases()->create([
            'input_data' => '7',
            'expected_output' => 'DA',
            'is_hidden' => false,
            'points_weight' => 100,
        ]);

        // Tutor session for Student 1 on Problem 1
        $tutorSession = TutorSession::create([
            'problem_id' => $this->problemOne->id,
            'student_id' => $this->studentOneId,
            'hints_given_count' => 2,
        ]);
        $tutorSession->messages()->create([
            'sender' => 'student',
            'content' => 'De ce pică pe numere negative?',
        ]);
        $tutorSession->messages()->create([
            'sender' => 'tutor',
            'content' => 'Cu ce valoare ai inițializat variabila `maxim`?',
            'hint_level' => 1,
            'helpful' => true,
        ]);

        // Student 1: wrong_answer then accepted on Problem 1, accepted on Problem 2
        Submission::create([
            'problem_id' => $this->problemOne->id,
            'student_id' => $this->studentOneId,
            'source_code' => 'int main(){ return 0; }',
            'coding_language' => 'cpp',
            'status' => 'wrong_answer',
            'score' => 50,
            'execution_time_ms' => 15,
            'telemetry' => ['session_duration_sec' => 100, 'submit_attempts' => 1],
            'created_at' => now()->subMinutes(10),
        ]);

        $this->analyzedSubmission = Submission::create([
            'problem_id' => $this->problemOne->id,
            'student_id' => $this->studentOneId,
            'source_code' => '#include <iostream>\nint main(){ return 0; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'execution_time_ms' => 12,
            'telemetry' => [
                'session_duration_sec' => 240,
                'active_typing_sec' => 160,
                'max_pause_sec' => 35,
                'submit_attempts' => 2,
                'tutor_session_id' => $tutorSession->id,
                'paste_events_count' => 0,
            ],
            'created_at' => now()->subMinutes(5),
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $this->analyzedSubmission->id,
            'status' => 'completed',
            'teacher_summary' => 'Ana a inițializat inițial maximul cu 0, dar s-a corectat după un indiciu de nivel 1.',
            'weaknesses' => ['conditii_limita'],
            'independence_level' => 'medium',
            'self_correction_observed' => true,
            'error_pattern' => 'logic_edge_cases',
            'recommended_focus' => 'Recapitularea inițializării valorilor extreme pe numere negative.',
        ]);

        Submission::create([
            'problem_id' => $this->problemTwo->id,
            'student_id' => $this->studentOneId,
            'source_code' => '#include <iostream>\nint main(){ return 0; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'execution_time_ms' => 10,
            'telemetry' => ['session_duration_sec' => 120, 'submit_attempts' => 1],
            'created_at' => now()->subMinutes(2),
        ]);

        // Student 2: compilation_error with low independence on Problem 1
        $studentTwoSub = Submission::create([
            'problem_id' => $this->problemOne->id,
            'student_id' => $this->studentTwoId,
            'source_code' => 'int main() { cout << 1 }',
            'coding_language' => 'cpp',
            'status' => 'compilation_error',
            'score' => 0,
            'execution_time_ms' => 0,
            'telemetry' => ['session_duration_sec' => 300, 'submit_attempts' => 3],
            'created_at' => now()->subMinutes(3),
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $studentTwoSub->id,
            'status' => 'completed',
            'teacher_summary' => 'Ion s-a blocat repetat în erori de sintaxă și condiții de oprire.',
            'weaknesses' => ['conditii_limita', 'sintaxa_cpp'],
            'independence_level' => 'low',
            'self_correction_observed' => false,
            'error_pattern' => 'syntax',
            'recommended_focus' => 'Exerciții ghidate de sintaxă de bază C++ și citirea erorilor de compilare.',
        ]);
    }
}
