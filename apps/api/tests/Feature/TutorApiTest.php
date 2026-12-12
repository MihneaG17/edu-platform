<?php

namespace Tests\Feature;

use App\Models\Classroom;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\TutorMessage;
use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class TutorApiTest extends TestCase
{
    private const JWT_SECRET = 'test-supabase-jwt-secret-with-at-least-32-chars';

    private string $teacherId;
    private string $studentId;
    private string $outsiderStudentId;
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

    public function test_enrolled_student_can_converse_with_tutor_and_hidden_tests_never_leak(): void
    {
        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['text' => 'Observă condiția din bucla `for`: ce valoare are `i` la ultimul pas?'],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $response = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/tutor/messages", [
                'message' => 'De ce iau Wrong Answer?',
                'source_code' => '#include <iostream>\nint main(){ int a,b; std::cin>>a>>b; std::cout<<a-b; }',
                'coding_language' => 'cpp',
                'last_evaluation_error' => 'Wrong Answer: expected 5, actual -1',
                'requested_hint_level' => 2,
            ]);

        $response->assertCreated()
            ->assertJsonPath('session.hints_given_count', 1)
            ->assertJsonPath('student_message.sender', 'student')
            ->assertJsonPath('tutor_message.sender', 'tutor')
            ->assertJsonPath('tutor_message.hint_level', 2);

        Http::assertSent(function (HttpClientRequest $request): bool {
            $body = json_encode($request->data(), JSON_UNESCAPED_UNICODE);
            if (! is_string($body)) {
                return false;
            }

            return str_contains($body, 'NIVEL 2')
                && str_contains($body, 'NU genera NICIODATĂ soluția completă')
                && str_contains($body, '2 3')
                && ! str_contains($body, 'SECRET_HIDDEN_INPUT_999')
                && ! str_contains($body, 'SECRET_HIDDEN_OUTPUT_999');
        });

        $sessionResponse = $this->withToken($this->makeJwt($this->studentId))
            ->getJson("/api/problems/{$this->problem->id}/tutor/session");

        $sessionResponse->assertOk()
            ->assertJsonPath('session.hints_given_count', 1)
            ->assertJsonCount(2, 'messages');
    }

    public function test_unenrolled_student_cannot_access_tutor_endpoints(): void
    {
        $this->withToken($this->makeJwt($this->outsiderStudentId))
            ->getJson("/api/problems/{$this->problem->id}/tutor/session")
            ->assertForbidden();

        $this->withToken($this->makeJwt($this->outsiderStudentId))
            ->postJson("/api/problems/{$this->problem->id}/tutor/messages", [
                'message' => 'Ajută-mă!',
            ])
            ->assertForbidden();
    }

    public function test_student_can_rate_own_tutor_message_and_others_cannot(): void
    {
        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['text' => 'Verifică semnul operației dintre `a` și `b`.'],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $created = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/tutor/messages", [
                'message' => 'Un indiciu?',
                'requested_hint_level' => 1,
            ])
            ->assertCreated();

        $tutorMessageId = $created->json('tutor_message.id');

        $this->withToken($this->makeJwt($this->outsiderStudentId))
            ->patchJson("/api/tutor/messages/{$tutorMessageId}/feedback", ['helpful' => false])
            ->assertForbidden();

        $this->withToken($this->makeJwt($this->studentId))
            ->patchJson("/api/tutor/messages/{$tutorMessageId}/feedback", ['helpful' => true])
            ->assertOk()
            ->assertJsonPath('message.helpful', true);

        $this->assertTrue(TutorMessage::find($tutorMessageId)?->helpful);
    }

    public function test_missing_api_key_returns_clean_503_without_saving_messages(): void
    {
        config()->set('ai.gemini.api_key', '');

        $response = $this->withToken($this->makeJwt($this->studentId))
            ->postJson("/api/problems/{$this->problem->id}/tutor/messages", [
                'message' => 'Salut!',
            ]);

        $response->assertStatus(503);
        $this->assertDatabaseCount('tutor_messages', 0);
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
        Schema::dropIfExists('tutor_messages');
        Schema::dropIfExists('tutor_sessions');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('test_cases');
        Schema::dropIfExists('problems');
        Schema::dropIfExists('classroom_materials');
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

        Schema::create('classroom_materials', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id');
            $table->string('title');
            $table->text('content_text');
            $table->timestamp('created_at')->nullable();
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
    }

    private function seedFixtures(): void
    {
        $this->teacherId = (string) Str::uuid();
        $this->studentId = (string) Str::uuid();
        $this->outsiderStudentId = (string) Str::uuid();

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
                'last_name' => 'Inscris',
                'email' => 'elev@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
            [
                'id' => $this->outsiderStudentId,
                'first_name' => 'Elev',
                'last_name' => 'Strain',
                'email' => 'strain@test.ro',
                'role' => 'student',
                'created_at' => now(),
            ],
        ]);

        $this->classroom = Classroom::create([
            'teacher_id' => $this->teacherId,
            'name' => 'Clasa X-A',
            'invite_code' => 'ABC123',
        ]);

        $this->classroom->students()->attach($this->studentId);

        $this->problem = $this->classroom->problems()->create([
            'name' => 'Suma a două numere',
            'description' => 'Se dau două numere întregi a și b. Afișează suma lor.',
            'difficulty' => 'easy',
            'concept_tags' => ['operatii_baza', 'io'],
        ]);

        $this->problem->testCases()->create([
            'input_data' => '2 3',
            'expected_output' => '5',
            'is_hidden' => false,
            'points_weight' => 50,
        ]);

        $this->problem->testCases()->create([
            'input_data' => 'SECRET_HIDDEN_INPUT_999',
            'expected_output' => 'SECRET_HIDDEN_OUTPUT_999',
            'is_hidden' => true,
            'points_weight' => 50,
        ]);
    }
}
