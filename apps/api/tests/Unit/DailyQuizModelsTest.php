<?php

namespace Tests\Unit;

use App\Models\DailyQuiz;
use App\Models\Profile;
use App\Models\QuizQuestion;
use Illuminate\Database\QueryException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class DailyQuizModelsTest extends TestCase
{
    private string $studentId;

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('quiz_questions');
        Schema::dropIfExists('daily_quizzes');
        Schema::dropIfExists('profiles');

        Schema::create('profiles', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('email')->unique();
            $table->string('role')->default('student');
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
            $table->date('last_active_date')->nullable();
            $table->string('preferred_language')->default('cpp');
            $table->timestamp('created_at')->nullable();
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

        $this->studentId = (string) Str::uuid();
        DB::table('profiles')->insert([
            'id' => $this->studentId,
            'email' => 'elev.mobile@example.com',
            'role' => 'student',
            'first_name' => 'Andrei',
            'last_name' => 'Popescu',
            'preferred_language' => 'cpp',
            'created_at' => now(),
        ]);
    }

    public function test_daily_quiz_serializes_postgres_text_array_and_relationships(): void
    {
        $quiz = DailyQuiz::create([
            'student_id' => $this->studentId,
            'quiz_date' => '2026-12-23',
            'coding_language' => 'cpp',
            'target_weaknesses' => ['conditii_limita', 'bucle_infinite'],
            'source_type' => DailyQuiz::SOURCE_AI_WEAKNESSES,
            'total_questions' => 5,
        ]);

        // Verify raw column matches PostgreSQL TEXT[] syntax
        $rawWeaknesses = DB::table('daily_quizzes')
            ->where('id', $quiz->id)
            ->value('target_weaknesses');
        $this->assertSame('{"conditii_limita","bucle_infinite"}', $rawWeaknesses);

        $fresh = DailyQuiz::with('student')->findOrFail($quiz->id);
        $this->assertSame(['conditii_limita', 'bucle_infinite'], $fresh->target_weaknesses);
        $this->assertSame('2026-12-23', $fresh->toArray()['quiz_date']);
        $this->assertSame($this->studentId, $fresh->student->id);
        $this->assertSame('not_started', $fresh->progressStatus());

        $profile = Profile::with('dailyQuizzes')->findOrFail($this->studentId);
        $this->assertCount(1, $profile->dailyQuizzes);

        // Empty array persists cleanly as '{}'
        $quiz->target_weaknesses = [];
        $quiz->save();
        $this->assertSame('{}', DB::table('daily_quizzes')->where('id', $quiz->id)->value('target_weaknesses'));
        $this->assertSame([], $quiz->fresh()->target_weaknesses);
    }

    public function test_unique_constraint_prevents_duplicate_daily_quiz_for_same_day(): void
    {
        DailyQuiz::create([
            'student_id' => $this->studentId,
            'quiz_date' => '2026-12-23',
            'target_weaknesses' => ['conditii_limita'],
        ]);

        $this->expectException(QueryException::class);

        DailyQuiz::create([
            'student_id' => $this->studentId,
            'quiz_date' => '2026-12-23',
            'target_weaknesses' => ['recursivitate'],
        ]);
    }

    public function test_quiz_question_masks_correct_index_and_explanation_until_answered(): void
    {
        $quiz = DailyQuiz::create([
            'student_id' => $this->studentId,
            'quiz_date' => '2026-12-23',
            'target_weaknesses' => ['conditii_limita'],
            'total_questions' => 1,
        ]);

        $question = QuizQuestion::create([
            'quiz_id' => $quiz->id,
            'order_index' => 0,
            'concept_tag' => 'conditii_limita',
            'question_type' => QuizQuestion::TYPE_CODE_TRACE,
            'question_text' => 'Ce afișează următoarea buclă?',
            'code_snippet' => "for (int i = 0; i <= 3; i++) cout << i;",
            'options' => ['012', '0123', '123', 'Buclă infinită'],
            'correct_index' => 1,
            'explanation' => 'Condiția i <= 3 include și valoarea 3, deci se afișează 0123.',
        ]);

        // Default serialization hides sensitive answer fields
        $defaultArray = $question->toArray();
        $this->assertArrayNotHasKey('correct_index', $defaultArray);
        $this->assertArrayNotHasKey('explanation', $defaultArray);

        // Unanswered student payload masks correct_index & explanation
        $unansweredPayload = $question->toStudentArray();
        $this->assertFalse($unansweredPayload['is_answered']);
        $this->assertNull($unansweredPayload['student_answer_index']);
        $this->assertArrayNotHasKey('correct_index', $unansweredPayload);
        $this->assertArrayNotHasKey('explanation', $unansweredPayload);
        $this->assertArrayNotHasKey('is_correct', $unansweredPayload);

        // Once answered, correct_index, explanation & is_correct are revealed
        $question->student_answer_index = 1;
        $question->answered_at = now();
        $question->save();

        $freshQuestion = $question->fresh();
        $this->assertTrue($freshQuestion->isAnswered());
        $this->assertTrue($freshQuestion->isCorrect());

        $answeredPayload = $freshQuestion->toStudentArray();
        $this->assertTrue($answeredPayload['is_answered']);
        $this->assertTrue($answeredPayload['is_correct']);
        $this->assertSame(1, $answeredPayload['correct_index']);
        $this->assertSame(
            'Condiția i <= 3 include și valoarea 3, deci se afișează 0123.',
            $answeredPayload['explanation']
        );

        // Quiz status reflects in_progress and completed transitions
        $this->assertSame('in_progress', $quiz->fresh()->progressStatus());
        $quiz->completed_at = now();
        $quiz->save();
        $this->assertSame('completed', $quiz->fresh()->progressStatus());
    }
}
