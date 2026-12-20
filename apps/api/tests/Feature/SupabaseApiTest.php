<?php

namespace Tests\Feature;

use Firebase\JWT\JWT;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class SupabaseApiTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('submissions');
        Schema::dropIfExists('classroom_students');
        Schema::dropIfExists('classrooms');
        Schema::dropIfExists('profiles');

        Schema::create('profiles', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('first_name')->nullable();
            $table->string('last_name')->nullable();
            $table->string('email')->unique()->nullable();
            $table->string('role')->default('student');
            $table->integer('xp_points')->default(0);
            $table->integer('current_streak')->default(0);
            $table->date('last_active_date')->nullable();
            $table->text('bio')->nullable();
            $table->string('school')->nullable();
            $table->string('grade_level')->nullable();
            $table->string('preferred_language')->default('cpp');
            $table->string('github_url')->nullable();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classrooms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('teacher_id');
            $table->string('name');
            $table->string('invite_code')->unique();
            $table->timestamp('created_at')->nullable();
        });

        Schema::create('classroom_students', function (Blueprint $table) {
            $table->uuid('classroom_id');
            $table->uuid('student_id');
            $table->timestamp('joined_at')->nullable();
        });

        Schema::create('submissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('problem_id');
            $table->uuid('student_id');
            $table->string('status');
            $table->timestamp('created_at')->nullable();
        });
    }

    public function test_health_endpoint_returns_ok(): void
    {
        $response = $this->getJson('/api/health');

        $response->assertOk()
            ->assertJson([
                'status' => 'ok',
                'service' => 'edu-platform-api',
            ]);
    }

    public function test_me_endpoint_requires_bearer_token(): void
    {
        $response = $this->getJson('/api/me');

        $response->assertUnauthorized();
    }

    public function test_me_endpoint_accepts_valid_supabase_jwt(): void
    {
        $secret = 'test-supabase-jwt-secret-with-at-least-32-chars';
        config()->set('supabase.jwt_secret', $secret);

        DB::table('profiles')->insert([
            'id' => '11111111-1111-1111-1111-111111111111',
            'first_name' => 'Test',
            'last_name' => 'Student',
            'email' => 'student@unibuc.ro',
            'role' => 'student',
            'xp_points' => 0,
            'current_streak' => 0,
            'created_at' => now(),
        ]);

        $token = JWT::encode([
            'sub' => '11111111-1111-1111-1111-111111111111',
            'email' => 'student@unibuc.ro',
            'role' => 'authenticated',
            'exp' => time() + 3600,
        ], $secret, 'HS256');

        $response = $this->withToken($token)->getJson('/api/me');

        $response->assertOk()
            ->assertJsonPath('profile.id', '11111111-1111-1111-1111-111111111111')
            ->assertJsonPath('profile.email', 'student@unibuc.ro');
    }
}

