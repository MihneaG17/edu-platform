<?php

namespace Tests\Feature;

use App\Models\AiSessionAnalysis;
use App\Models\DailyQuiz;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\QuizQuestion;
use App\Models\Submission;
use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class MobileQuizApiTest extends TestCase
{
    private const JWT_SECRET = 'test-supabase-jwt-secret-with-at-least-32-chars';

    private string $teacherId;
    private string $studentId;
    private string $otherStudentId;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse('2026-12-23 15:00:00'));

        config()->set('supabase.jwt_secret', self::JWT_SECRET);
        config()->set('ai.provider', 'gemini');
        config()->set('ai.gemini.api_key', 'fake-gemini-key');
        config()->set('ai.gemini.model', 'gemini-3.5-flash-lite');

        $this->createTestSchema();
        $this->seedUsers();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_unauthenticated_and_teacher_users_cannot_access_mobile_quiz_endpoints(): void
    {
        $this->getJson('/api/mobile/profile-summary')->assertUnauthorized();
        $this->getJson('/api/mobile/daily-quiz')->assertUnauthorized();
        $this->getJson('/api/mobile/quizzes/history')->assertUnauthorized();

        $teacherToken = $this->makeJwt($this->teacherId);

        $this->withToken($teacherToken)->getJson('/api/mobile/profile-summary')->assertForbidden();
        $this->withToken($teacherToken)->getJson('/api/mobile/daily-quiz')->assertForbidden();
        $this->withToken($teacherToken)->getJson('/api/mobile/quizzes/history')->assertForbidden();
    }

    public function test_daily_quiz_generates_from_ai_weaknesses_masks_answers_and_is_idempotent(): void
    {
        $this->seedRecentWeakness($this->studentId, ['conditii_limita', 'bucle_infinite']);
        $this->fakeGeminiQuizResponse(['conditii_limita', 'bucle_infinite']);

        $token = $this->makeJwt($this->studentId);

        // First call generates quiz via LLM and hides correct_index & explanation
        $response = $this->withToken($token)->getJson('/api/mobile/daily-quiz');

        $response->assertOk()
            ->assertJsonPath('quiz.quiz_date', '2026-12-23')
            ->assertJsonPath('quiz.status', 'not_started')
            ->assertJsonPath('quiz.source_type', 'ai_weaknesses')
            ->assertJsonPath('quiz.total_questions', 5)
            ->assertJsonCount(5, 'questions');

        foreach ($response->json('questions') as $q) {
            $this->assertFalse($q['is_answered']);
            $this->assertNull($q['student_answer_index']);
            $this->assertArrayNotHasKey('correct_index', $q);
            $this->assertArrayNotHasKey('explanation', $q);
            $this->assertArrayNotHasKey('is_correct', $q);
            $this->assertCount(4, $q['options']);
        }

        // Second call on the same day returns the exact same quiz with ZERO extra LLM calls
        $second = $this->withToken($token)->getJson('/api/mobile/daily-quiz');
        $second->assertOk()
            ->assertJsonPath('quiz.id', $response->json('quiz.id'));

        Http::assertSentCount(1);
    }

    public function test_full_answer_flow_awards_xp_updates_streak_and_prevents_re_answering(): void
    {
        $this->seedRecentWeakness($this->studentId, ['conditii_limita', 'bucle_infinite']);
        $this->fakeGeminiQuizResponse(['conditii_limita', 'bucle_infinite']);

        $token = $this->makeJwt($this->studentId);

        // Home before starting shows today_quiz = null
        $this->withToken($token)
            ->getJson('/api/mobile/profile-summary')
            ->assertOk()
            ->assertJsonPath('today_quiz', null)
            ->assertJsonPath('active_weaknesses.0.tag', 'conditii_limita')
            ->assertJsonCount(7, 'last_7_days');

        // Start today's quiz
        $quizResponse = $this->withToken($token)->getJson('/api/mobile/daily-quiz')->assertOk();
        $quizId = (string) $quizResponse->json('quiz.id');
        $questions = $quizResponse->json('questions');

        // Answer Q1 correctly (correct_index = 0 in fake response)
        $a1 = $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[0]['id'],
            'answer_index' => 0,
        ]);

        $a1->assertOk()
            ->assertJsonPath('is_correct', true)
            ->assertJsonPath('correct_index', 0)
            ->assertJsonPath('score', 1)
            ->assertJsonPath('answered_count', 1)
            ->assertJsonPath('quiz_completed', false)
            ->assertJsonPath('gamification', null);

        // Re-answering Q1 is blocked with 409 Conflict
        $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[0]['id'],
            'answer_index' => 2,
        ])->assertStatus(409);

        // Profile summary now shows in_progress
        $this->withToken($token)
            ->getJson('/api/mobile/profile-summary')
            ->assertOk()
            ->assertJsonPath('today_quiz.status', 'in_progress')
            ->assertJsonPath('today_quiz.answered_count', 1);

        // Incomplete quiz cannot be reviewed via GET /api/mobile/quizzes/{quizId}
        $this->withToken($token)
            ->getJson("/api/mobile/quizzes/{$quizId}")
            ->assertStatus(422);

        // Answer Q2 wrongly (correct_index = 1, student picks 3)
        $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[1]['id'],
            'answer_index' => 3,
        ])->assertOk()
            ->assertJsonPath('is_correct', false)
            ->assertJsonPath('correct_index', 1)
            ->assertJsonPath('score', 1);

        // Answer Q3 (correct = 2), Q4 (correct = 1), Q5 (correct = 0) all correctly -> final score 4/5
        $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[2]['id'],
            'answer_index' => 2,
        ])->assertOk()->assertJsonPath('score', 2);

        $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[3]['id'],
            'answer_index' => 1,
        ])->assertOk()->assertJsonPath('score', 3);

        $final = $this->withToken($token)->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
            'question_id' => $questions[4]['id'],
            'answer_index' => 0,
        ]);

        // 4 correct * 10 + 20 completion bonus = 60 XP; streak = 1
        $final->assertOk()
            ->assertJsonPath('is_correct', true)
            ->assertJsonPath('score', 4)
            ->assertJsonPath('answered_count', 5)
            ->assertJsonPath('quiz_completed', true)
            ->assertJsonPath('gamification.xp_awarded', 60)
            ->assertJsonPath('gamification.total_xp', 60)
            ->assertJsonPath('gamification.current_streak', 1)
            ->assertJsonPath('gamification.already_awarded', false);

        // Verify persisted profile & review endpoint now works
        $student = Profile::findOrFail($this->studentId);
        $this->assertSame(60, (int) $student->xp_points);
        $this->assertSame(1, (int) $student->current_streak);

        $review = $this->withToken($token)->getJson("/api/mobile/quizzes/{$quizId}");
        $review->assertOk()
            ->assertJsonPath('quiz.status', 'completed')
            ->assertJsonPath('quiz.xp_awarded', 60)
            ->assertJsonCount(5, 'questions');
        $this->assertArrayHasKey('correct_index', $review->json('questions.0'));
        $this->assertArrayHasKey('explanation', $review->json('questions.0'));
    }

    public function test_student_cannot_answer_or_view_another_students_quiz(): void
    {
        $this->fakeGeminiQuizResponse(['conditii_limita', 'initializare_variabile']);

        $studentAToken = $this->makeJwt($this->studentId);
        $studentBToken = $this->makeJwt($this->otherStudentId);

        $quizRes = $this->withToken($studentAToken)->getJson('/api/mobile/daily-quiz')->assertOk();
        $quizId = (string) $quizRes->json('quiz.id');
        $firstQuestionId = (string) $quizRes->json('questions.0.id');

        $this->withToken($studentBToken)
            ->postJson("/api/mobile/daily-quiz/{$quizId}/answer", [
                'question_id' => $firstQuestionId,
                'answer_index' => 0,
            ])
            ->assertForbidden();

        $this->withToken($studentBToken)
            ->getJson("/api/mobile/quizzes/{$quizId}")
            ->assertForbidden();
    }

    public function test_history_endpoint_aggregates_concept_mastery_and_streak_calendar(): void
    {
        // Seed a completed quiz from 2 days ago
        $quiz = DailyQuiz::create([
            'student_id' => $this->studentId,
            'quiz_date' => '2026-12-21',
            'coding_language' => 'cpp',
            'target_weaknesses' => ['conditii_limita', 'bucle_infinite'],
            'source_type' => DailyQuiz::SOURCE_AI_WEAKNESSES,
            'score' => 3,
            'total_questions' => 4,
            'xp_awarded' => 50,
            'completed_at' => now()->subDays(2),
        ]);

        // conditii_limita: 2/2 correct -> 100% ('remediated')
        QuizQuestion::create([
            'quiz_id' => $quiz->id,
            'order_index' => 0,
            'concept_tag' => 'conditii_limita',
            'question_type' => 'code_trace',
            'question_text' => 'Q1',
            'code_snippet' => 'cout << 1;',
            'options' => ['1', '2', '3', '4'],
            'correct_index' => 0,
            'explanation' => 'Exp 1',
            'student_answer_index' => 0,
            'answered_at' => now()->subDays(2),
        ]);
        QuizQuestion::create([
            'quiz_id' => $quiz->id,
            'order_index' => 1,
            'concept_tag' => 'conditii_limita',
            'question_type' => 'find_bug',
            'question_text' => 'Q2',
            'code_snippet' => 'cout << 2;',
            'options' => ['1', '2', '3', '4'],
            'correct_index' => 1,
            'explanation' => 'Exp 2',
            'student_answer_index' => 1,
            'answered_at' => now()->subDays(2),
        ]);

        // bucle_infinite: 1/2 correct -> 50% ('in_progress')
        QuizQuestion::create([
            'quiz_id' => $quiz->id,
            'order_index' => 2,
            'concept_tag' => 'bucle_infinite',
            'question_type' => 'find_bug',
            'question_text' => 'Q3',
            'code_snippet' => 'while(1){}',
            'options' => ['A', 'B', 'C', 'D'],
            'correct_index' => 2,
            'explanation' => 'Exp 3',
            'student_answer_index' => 2,
            'answered_at' => now()->subDays(2),
        ]);
        QuizQuestion::create([
            'quiz_id' => $quiz->id,
            'order_index' => 3,
            'concept_tag' => 'bucle_infinite',
            'question_type' => 'multiple_choice',
            'question_text' => 'Q4',
            'code_snippet' => null,
            'options' => ['A', 'B', 'C', 'D'],
            'correct_index' => 0,
            'explanation' => 'Exp 4',
            'student_answer_index' => 3,
            'answered_at' => now()->subDays(2),
        ]);

        $response = $this->withToken($this->makeJwt($this->studentId))
            ->getJson('/api/mobile/quizzes/history');

        $response->assertOk()
            ->assertJsonPath('summary.total_completed_quizzes', 1)
            ->assertJsonPath('summary.total_answered_questions', 4)
            ->assertJsonPath('summary.overall_accuracy_pct', 75)
            ->assertJsonCount(14, 'streak_calendar')
            ->assertJsonCount(1, 'quizzes');

        $mastery = collect($response->json('concept_mastery'))->keyBy('tag');
        $this->assertSame(100, $mastery['conditii_limita']['accuracy_pct']);
        $this->assertSame('remediated', $mastery['conditii_limita']['status']);
        $this->assertSame(50, $mastery['bucle_infinite']['accuracy_pct']);
        $this->assertSame('in_progress', $mastery['bucle_infinite']['status']);
    }

    /**
     * @param  array<int, string>  $weaknesses
     */
    private function seedRecentWeakness(string $studentId, array $weaknesses): void
    {
        $problem = Problem::create([
            'name' => 'Test Problem',
            'description' => 'Enunț',
            'difficulty' => 'easy',
            'concept_tags' => ['bucle'],
        ]);

        $submission = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $studentId,
            'status' => 'accepted',
            'score' => 100,
            'created_at' => now()->subDay(),
        ]);

        AiSessionAnalysis::create([
            'submission_id' => $submission->id,
            'status' => 'completed',
            'teacher_summary' => 'Rezumat pedagogic intern (nu trebuie expus elevului).',
            'weaknesses' => $weaknesses,
        ]);
    }

    /**
     * @param  array<int, string>  $tags
     */
    private function fakeGeminiQuizResponse(array $tags): void
    {
        $t1 = $tags[0] ?? 'conditii_limita';
        $t2 = $tags[1] ?? $t1;

        $payload = [
            'questions' => [
                [
                    'concept_tag' => $t1,
                    'question_type' => 'code_trace',
                    'question_text' => 'Ce afișează codul?',
                    'code_snippet' => 'for (int i = 0; i < 3; i++) cout << i;',
                    'options' => ['012', '123', '0123', 'Eroare'],
                    'correct_index' => 0,
                    'explanation' => 'Indicele ia valorile 0, 1, 2.',
                ],
                [
                    'concept_tag' => $t2,
                    'question_type' => 'find_bug',
                    'question_text' => 'Unde este eroarea din buclă?',
                    'code_snippet' => "int i = 0;\nwhile (i < 5) cout << i;",
                    'options' => ['Inițializarea i = 0', 'Lipsește i++', 'Condiția i < 5', 'Lipsește endl'],
                    'correct_index' => 1,
                    'explanation' => 'Fără incrementarea lui i bucla devine infinită.',
                ],
                [
                    'concept_tag' => $t1,
                    'question_type' => 'code_trace',
                    'question_text' => 'Ce afișează fragmentul?',
                    'code_snippet' => "int s = 1;\nfor (int i = 1; i <= 3; i++) s *= i;\ncout << s;",
                    'options' => ['3', '5', '6', '9'],
                    'correct_index' => 2,
                    'explanation' => '1 * 1 * 2 * 3 = 6.',
                ],
                [
                    'concept_tag' => $t2,
                    'question_type' => 'find_bug',
                    'question_text' => 'Ce cauzează accesarea în afara vectorului?',
                    'code_snippet' => "int v[3] = {1, 2, 3};\nfor (int i = 0; i <= 3; i++) cout << v[i];",
                    'options' => ['Dimensiunea 3', 'Condiția i <= 3 în loc de i < 3', 'Lipsa lui return 0', 'Tipul int'],
                    'correct_index' => 1,
                    'explanation' => 'Indecșii valizi pentru un vector de 3 elemente sunt 0, 1 și 2.',
                ],
                [
                    'concept_tag' => $t1,
                    'question_type' => 'multiple_choice',
                    'question_text' => 'Ce caz limită trebuie verificat la calculul minimului?',
                    'code_snippet' => null,
                    'options' => ['Vector cu numere negative', 'Vector cu numere pare', 'Vector sortat crescător', 'Vector de dimensiune pară'],
                    'correct_index' => 0,
                    'explanation' => 'Inițializarea cu 0 dă rezultat greșit pentru numere strict negative.',
                ],
            ],
        ];

        Http::fake([
            'https://generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['text' => json_encode($payload, JSON_UNESCAPED_UNICODE)],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);
    }

    private function makeJwt(string $userId): string
    {
        return JWT::encode([
            'sub' => $userId,
            'aud' => 'authenticated',
            'exp' => now()->addHour()->timestamp,
        ], self::JWT_SECRET, 'HS256');
    }

    private function createTestSchema(): void
    {
        Schema::dropIfExists('quiz_questions');
        Schema::dropIfExists('daily_quizzes');
        Schema::dropIfExists('ai_session_analyses');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('problems');
        Schema::dropIfExists('classroom_students');
        Schema::dropIfExists('classrooms');
        Schema::dropIfExists('profiles');

        Schema::create('profiles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->string('role')->default('student');
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('school')->nullable();
            $table->string('grade_level')->nullable();
            $table->string('preferred_language')->default('cpp');
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
            $table->date('last_active_date')->nullable();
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
            $table->uuid('lesson_id')->nullable();
            $table->boolean('is_public')->default(false);
            $table->string('name');
            $table->text('description')->default('');
            $table->string('difficulty')->default('easy');
            $table->integer('time_limit_ms')->default(1000);
            $table->integer('memory_limit_mb')->default(64);
            $table->text('concept_tags')->default('{}');
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('submissions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->uuid('student_id');
            $table->text('source_code')->default('');
            $table->string('coding_language')->default('cpp');
            $table->string('status')->default('accepted');
            $table->integer('score')->default(100);
            $table->integer('execution_time_ms')->nullable();
            $table->integer('memory_used_kb')->nullable();
            $table->json('telemetry')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('ai_session_analyses', function (Blueprint $table): void {
            $table->uuid('submission_id')->primary();
            $table->string('status')->default('completed');
            $table->text('teacher_summary')->nullable();
            $table->text('weaknesses')->default('{}');
            $table->string('independence_level')->nullable();
            $table->boolean('self_correction_observed')->default(false);
            $table->string('error_pattern')->nullable();
            $table->text('recommended_focus')->nullable();
            $table->timestamps();
        });

        Schema::create('daily_quizzes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('student_id');
            $table->date('quiz_date');
            $table->string('coding_language')->default('cpp');
            $table->text('target_weaknesses')->default('{}');
            $table->string('source_type')->default('ai_weaknesses');
            $table->integer('score')->default(0);
            $table->integer('total_questions')->default(5);
            $table->integer('xp_awarded')->default(0);
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->unique(['student_id', 'quiz_date']);
        });

        Schema::create('quiz_questions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('quiz_id');
            $table->integer('order_index')->default(0);
            $table->string('concept_tag');
            $table->string('question_type');
            $table->text('question_text');
            $table->text('code_snippet')->nullable();
            $table->json('options');
            $table->integer('correct_index');
            $table->text('explanation');
            $table->integer('student_answer_index')->nullable();
            $table->timestamp('answered_at')->nullable();
        });
    }

    private function seedUsers(): void
    {
        $this->teacherId = (string) Str::uuid();
        $this->studentId = (string) Str::uuid();
        $this->otherStudentId = (string) Str::uuid();

        DB::table('profiles')->insert([
            [
                'id' => $this->teacherId,
                'email' => 'teacher.mobile@example.com',
                'role' => 'teacher',
                'first_name' => 'Elena',
                'last_name' => 'Profesor',
                'preferred_language' => 'cpp',
                'xp_points' => 0,
                'current_streak' => 0,
                'created_at' => now(),
            ],
            [
                'id' => $this->studentId,
                'email' => 'student.a@example.com',
                'role' => 'student',
                'first_name' => 'Andrei',
                'last_name' => 'Elev',
                'preferred_language' => 'cpp',
                'xp_points' => 0,
                'current_streak' => 0,
                'created_at' => now(),
            ],
            [
                'id' => $this->otherStudentId,
                'email' => 'student.b@example.com',
                'role' => 'student',
                'first_name' => 'Vlad',
                'last_name' => 'Coleg',
                'preferred_language' => 'python',
                'xp_points' => 0,
                'current_streak' => 0,
                'created_at' => now(),
            ],
        ]);
    }
}
