<?php

namespace Tests\Feature;

use App\Jobs\AnalyzeSubmissionSessionJob;
use App\Models\AiSessionAnalysis;
use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Submission;
use App\Models\TutorSession;
use App\Services\CodeRunnerService;
use App\Services\SessionAnalysisService;
use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class SessionAnalysisTest extends TestCase
{
    private const JWT_SECRET = 'test-supabase-jwt-secret-with-at-least-32-chars';

    private string $teacherId;
    private string $studentId;
    private Classroom $classroom;
    private Problem $problem;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('supabase.jwt_secret', self::JWT_SECRET);
        config()->set('ai.provider', 'gemini');
        config()->set('ai.gemini.api_key', 'fake-gemini-key');
        config()->set('ai.gemini.model', 'gemini-2.5-flash');

        $this->createTestSchema();
        $this->seedFixtures();
    }

    public function test_accepted_submission_dispatches_async_analysis_job_and_enriches_telemetry(): void
    {
        Queue::fake();

        $runnerMock = Mockery::mock(CodeRunnerService::class);
        $runnerMock->shouldReceive('evaluate')->once()->andReturn([
            'status' => 'accepted',
            'score' => 100,
            'max_score' => 100,
            'execution_time_ms' => 15,
            'compiler_output' => null,
            'results' => [
                [
                    'test_number' => 1,
                    'is_hidden' => false,
                    'status' => 'passed',
                    'points_earned' => 100,
                    'points_weight' => 100,
                    'execution_time_ms' => 15,
                ],
            ],
        ]);
        $this->app->instance(CodeRunnerService::class, $runnerMock);

        $response = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/submissions", [
                'source_code' => '#include <iostream>\nint main(){ int a,b; std::cin>>a>>b; std::cout<<a+b; }',
                'coding_language' => 'cpp',
                'telemetry' => [
                    'session_started_at' => '2026-12-12T20:00:00Z',
                    'session_duration_sec' => 180,
                    'active_typing_sec' => 120,
                    'pause_events' => [['at_sec' => 60, 'duration_sec' => 30]],
                    'max_pause_sec' => 30,
                    'total_pause_sec' => 30,
                    'run_attempts' => 0,
                    'submit_attempts' => 2,
                    'error_counts' => [
                        'compilation_error' => 1,
                        'wrong_answer' => 0,
                        'runtime_error' => 0,
                        'time_limit_exceeded' => 0,
                    ],
                    'error_timeline' => [
                        ['at_sec' => 90, 'type' => 'compilation_error', 'summary' => "expected ';'"],
                    ],
                    'paste_events_count' => 0,
                    'tutor_session_id' => null,
                    'tutor_messages_count' => 0,
                    'max_hint_level_used' => 0,
                ],
            ]);

        $response->assertCreated()
            ->assertJsonPath('analysis_status', 'pending')
            ->assertJsonPath('submission.telemetry.error_timeline.1.type', 'accepted')
            ->assertJsonPath('submission.telemetry.error_timeline.1.passed', 1);

        $submissionId = (string) $response->json('submission.id');

        $this->assertDatabaseHas('ai_session_analyses', [
            'submission_id' => $submissionId,
            'status' => 'pending',
        ]);

        Queue::assertPushed(AnalyzeSubmissionSessionJob::class, function (AnalyzeSubmissionSessionJob $job) use ($submissionId): bool {
            return $job->submissionId === $submissionId;
        });
    }

    public function test_failed_submission_dispatches_only_when_threshold_is_reached(): void
    {
        Queue::fake();

        $runnerMock = Mockery::mock(CodeRunnerService::class);
        $runnerMock->shouldReceive('evaluate')->twice()->andReturn([
            'status' => 'wrong_answer',
            'score' => 0,
            'max_score' => 100,
            'execution_time_ms' => 12,
            'compiler_output' => null,
            'results' => [
                [
                    'test_number' => 1,
                    'is_hidden' => false,
                    'status' => 'wrong_answer',
                    'points_earned' => 0,
                    'points_weight' => 100,
                    'execution_time_ms' => 12,
                ],
            ],
        ]);
        $this->app->instance(CodeRunnerService::class, $runnerMock);

        // 1st failed attempt -> no job dispatched
        $first = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/submissions", [
                'source_code' => 'int main(){}',
                'coding_language' => 'cpp',
                'telemetry' => ['submit_attempts' => 1],
            ]);

        $first->assertCreated()->assertJsonPath('analysis_status', null);
        Queue::assertNothingPushed();

        // 3rd failed attempt in session -> job dispatched
        $third = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/submissions", [
                'source_code' => 'int main(){}',
                'coding_language' => 'cpp',
                'telemetry' => ['submit_attempts' => 3],
            ]);

        $third->assertCreated()->assertJsonPath('analysis_status', 'pending');
        Queue::assertPushed(AnalyzeSubmissionSessionJob::class, 1);
    }

    public function test_analyze_submission_session_job_saves_structured_analysis(): void
    {
        $tutorSession = TutorSession::create([
            'problem_id' => $this->problem->id,
            'student_id' => $this->studentId,
            'hints_given_count' => 1,
        ]);

        $tutorSession->messages()->create([
            'sender' => 'student',
            'content' => 'Nu știu de ce pică testul de limită.',
        ]);
        $tutorSession->messages()->create([
            'sender' => 'tutor',
            'content' => 'Verifică ce se întâmplă când a și b sunt negative.',
            'hint_level' => 2,
        ]);

        $submission = Submission::create([
            'problem_id' => $this->problem->id,
            'student_id' => $this->studentId,
            'source_code' => '#include <iostream>\nint main(){ int a,b; std::cin>>a>>b; std::cout<<a+b; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'execution_time_ms' => 10,
            'telemetry' => [
                'session_duration_sec' => 320,
                'active_typing_sec' => 210,
                'max_pause_sec' => 45,
                'total_pause_sec' => 90,
                'submit_attempts' => 2,
                'error_counts' => ['wrong_answer' => 1, 'compilation_error' => 0],
                'error_timeline' => [
                    ['at_sec' => 150, 'type' => 'wrong_answer', 'passed' => 0, 'total' => 1],
                    ['at_sec' => 320, 'type' => 'accepted', 'passed' => 1, 'total' => 1],
                ],
                'paste_events_count' => 0,
                'tutor_session_id' => $tutorSession->id,
                'tutor_messages_count' => 1,
                'max_hint_level_used' => 2,
            ],
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $submission->id,
            'status' => 'pending',
            'weaknesses' => [],
        ]);

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                [
                                    'text' => json_encode([
                                        'teacher_summary' => 'Elevul a întâmpinat o eroare de logică la prima încercare, dar s-a corectat după un indiciu de nivel 2.',
                                        'weaknesses' => ['conditii_limita', 'operatii_baza', 'tag_inventat_invalid'],
                                        'independence_level' => 'medium',
                                        'self_correction_observed' => true,
                                        'error_pattern' => 'logic_edge_cases',
                                        'recommended_focus' => 'Exersarea verificării cazurilor limită înainte de trimitere.',
                                    ], JSON_UNESCAPED_UNICODE),
                                ],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $job = new AnalyzeSubmissionSessionJob($submission->id);
        $job->handle(app(SessionAnalysisService::class));

        Http::assertSent(function (HttpClientRequest $request): bool {
            $body = json_encode($request->data(), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            return is_string($body)
                && data_get($request->data(), 'generationConfig.responseMimeType') === 'application/json'
                && str_contains($body, 'Nu știu de ce pică testul de limită');
        });

        /** @var AiSessionAnalysis|null $analysis */
        $analysis = AiSessionAnalysis::query()->find($submission->id);

        $this->assertNotNull($analysis);
        $this->assertSame('completed', $analysis->status);
        $this->assertSame(['conditii_limita', 'operatii_baza'], $analysis->weaknesses);
        $this->assertSame('medium', $analysis->independence_level);
        $this->assertTrue($analysis->self_correction_observed);
        $this->assertSame('logic_edge_cases', $analysis->error_pattern);
        $this->assertStringContainsString('cazurilor limită', (string) $analysis->recommended_focus);
    }

    public function test_failed_job_marks_analysis_status_as_failed(): void
    {
        $submission = Submission::create([
            'problem_id' => $this->problem->id,
            'student_id' => $this->studentId,
            'source_code' => 'int main(){}',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
            'telemetry' => [],
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $submission->id,
            'status' => 'pending',
            'weaknesses' => [],
        ]);

        $job = new AnalyzeSubmissionSessionJob($submission->id);
        $job->failed(new RuntimeException('Upstream LLM unavailable'));

        /** @var AiSessionAnalysis|null $analysis */
        $analysis = AiSessionAnalysis::query()->find($submission->id);
        $this->assertSame('failed', $analysis?->status);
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
            $table->uuid('classroom_id');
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

        $this->classroom = Classroom::create([
            'teacher_id' => $this->teacherId,
            'name' => 'Clasa X-A',
            'invite_code' => 'XYZ999',
        ]);

        $this->classroom->students()->attach($this->studentId);

        $this->problem = $this->classroom->problems()->create([
            'name' => 'Suma a două numere',
            'description' => 'Afișează a + b.',
            'difficulty' => 'easy',
            'concept_tags' => ['operatii_baza'],
        ]);

        $this->problem->testCases()->create([
            'input_data' => '2 3',
            'expected_output' => '5',
            'is_hidden' => false,
            'points_weight' => 100,
        ]);
    }
}
