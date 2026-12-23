<?php

namespace Tests\Unit;

use App\Models\DailyQuiz;
use App\Models\Problem;
use App\Models\Profile;
use App\Models\Submission;
use App\Services\GamificationService;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class GamificationServiceTest extends TestCase
{
    private GamificationService $service;
    private string $studentId;

    protected function setUp(): void
    {
        parent::setUp();

        $this->service = new GamificationService();

        Schema::dropIfExists('daily_quizzes');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('problems');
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
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('problems', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('classroom_id')->nullable();
            $table->uuid('lesson_id')->nullable();
            $table->boolean('is_public')->default(true);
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

        $this->studentId = (string) Str::uuid();
        DB::table('profiles')->insert([
            'id' => $this->studentId,
            'email' => 'gamification.student@example.com',
            'role' => 'student',
            'first_name' => 'Maria',
            'last_name' => 'Ionescu',
            'xp_points' => 0,
            'current_streak' => 0,
            'last_active_date' => null,
            'created_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_award_problem_solved_grants_xp_once_and_updates_streak(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-23 10:00:00'));

        $profile = Profile::findOrFail($this->studentId);
        $problem = Problem::create([
            'name' => 'Suma elementelor',
            'description' => 'Calculează suma.',
            'difficulty' => 'medium',
        ]);

        $firstSub = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $profile->id,
            'source_code' => 'int main(){}',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
        ]);

        $result1 = $this->service->awardProblemSolved($profile, $problem, $firstSub);

        $this->assertSame(100, $result1['xp_awarded']);
        $this->assertSame(100, $result1['total_xp']);
        $this->assertSame(1, $result1['current_streak']);
        $this->assertSame('2026-12-23', $profile->fresh()->last_active_date);

        // Second accepted submission on same problem does NOT award XP again
        $secondSub = Submission::create([
            'problem_id' => $problem->id,
            'student_id' => $profile->id,
            'source_code' => 'int main(){ return 0; }',
            'coding_language' => 'cpp',
            'status' => 'accepted',
            'score' => 100,
        ]);

        $result2 = $this->service->awardProblemSolved($profile->fresh(), $problem, $secondSub);

        $this->assertSame(0, $result2['xp_awarded']);
        $this->assertSame(100, $result2['total_xp']);
        $this->assertSame(1, $result2['current_streak']);
    }

    public function test_award_daily_quiz_completed_calculates_xp_and_is_idempotent(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-23 14:00:00'));

        $profile = Profile::findOrFail($this->studentId);

        // Partial score: 3/5 => 3*10 + 20 = 50 XP
        $quiz = DailyQuiz::create([
            'student_id' => $profile->id,
            'quiz_date' => '2026-12-23',
            'score' => 3,
            'total_questions' => 5,
            'target_weaknesses' => ['conditii_limita'],
        ]);

        $result = $this->service->awardDailyQuizCompleted($profile, $quiz);

        $this->assertFalse($result['already_awarded']);
        $this->assertSame(50, $result['xp_awarded']);
        $this->assertSame(50, $result['total_xp']);
        $this->assertSame(1, $result['current_streak']);
        $this->assertSame(50, $quiz->fresh()->xp_awarded);
        $this->assertNotNull($quiz->fresh()->completed_at);

        // Re-running on the same quiz must be idempotent (no double XP)
        $repeat = $this->service->awardDailyQuizCompleted($profile->fresh(), $quiz->fresh());

        $this->assertTrue($repeat['already_awarded']);
        $this->assertSame(50, $repeat['xp_awarded']);
        $this->assertSame(50, $repeat['total_xp']);
        $this->assertSame(50, $profile->fresh()->xp_points);
    }

    public function test_perfect_score_and_zero_score_quiz_xp_calculations(): void
    {
        // Perfect 5/5 => 5*10 + 20 + 10 = 80 XP
        $this->assertSame(80, $this->service->calculateDailyQuizXp(5, 5));
        // Zero 0/5 => 0*10 + 20 = 20 XP completion bonus
        $this->assertSame(20, $this->service->calculateDailyQuizXp(0, 5));
    }

    public function test_unified_streak_syncs_across_web_and_mobile_and_resets_after_gap(): void
    {
        // Day 1: Student completes Daily Quiz on mobile -> streak = 1
        Carbon::setTestNow(Carbon::parse('2026-12-21 18:00:00'));
        $profile = Profile::findOrFail($this->studentId);

        $quizDay1 = DailyQuiz::create([
            'student_id' => $profile->id,
            'quiz_date' => '2026-12-21',
            'score' => 5,
            'total_questions' => 5,
        ]);
        $r1 = $this->service->awardDailyQuizCompleted($profile, $quizDay1);
        $this->assertSame(80, $r1['total_xp']);
        $this->assertSame(1, $r1['current_streak']);

        // Day 2 (consecutive day): Student solves a Hard problem on web -> streak = 2
        Carbon::setTestNow(Carbon::parse('2026-12-22 11:00:00'));
        $hardProblem = Problem::create([
            'name' => 'Grafuri',
            'description' => 'BFS',
            'difficulty' => 'hard',
        ]);
        $sub = Submission::create([
            'problem_id' => $hardProblem->id,
            'student_id' => $profile->id,
            'status' => 'accepted',
            'score' => 100,
        ]);
        $r2 = $this->service->awardProblemSolved($profile->fresh(), $hardProblem, $sub);
        $this->assertSame(150, $r2['xp_awarded']);
        $this->assertSame(230, $r2['total_xp']);
        $this->assertSame(2, $r2['current_streak']);

        // Same Day 2 evening: Student ALSO completes Daily Quiz on mobile -> XP granted, streak stays 2
        Carbon::setTestNow(Carbon::parse('2026-12-22 20:00:00'));
        $quizDay2 = DailyQuiz::create([
            'student_id' => $profile->id,
            'quiz_date' => '2026-12-22',
            'score' => 4,
            'total_questions' => 5,
        ]);
        $r3 = $this->service->awardDailyQuizCompleted($profile->fresh(), $quizDay2);
        $this->assertSame(60, $r3['xp_awarded']);
        $this->assertSame(290, $r3['total_xp']);
        $this->assertSame(2, $r3['current_streak']);

        // Day 5 (missed Days 3 & 4): Student completes Daily Quiz -> streak resets to 1
        Carbon::setTestNow(Carbon::parse('2026-12-25 09:00:00'));
        $quizDay5 = DailyQuiz::create([
            'student_id' => $profile->id,
            'quiz_date' => '2026-12-25',
            'score' => 2,
            'total_questions' => 5,
        ]);
        $r4 = $this->service->awardDailyQuizCompleted($profile->fresh(), $quizDay5);
        $this->assertSame(40, $r4['xp_awarded']);
        $this->assertSame(330, $r4['total_xp']);
        $this->assertSame(1, $r4['current_streak']);
    }
}
