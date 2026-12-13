<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Models\Profile;
use App\Http\Controllers\AnalyticsController;
use App\Http\Controllers\ClassroomController;
use App\Http\Controllers\ProblemController;
use App\Http\Controllers\SubmissionController;
use App\Http\Controllers\TutorController;

Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'service' => 'edu-platform-api',
        'php_version' => PHP_VERSION,
        'laravel_version' => app()->version(),
    ]);
});

Route::middleware('supabase.auth')->group(function () {
    Route::get('/me', function (Request $request) {
        $userId = $request->attributes->get('supabase_user_id');
        $profile = Profile::find($userId);

        if (!$profile) {
            return response()->json(['message' => 'Profile not found.'], 404);
        }

        return response()->json([
            'profile' => $profile,
        ]);
    });

    Route::middleware('role:student,teacher')->group(function () {
        Route::get('/classrooms', [ClassroomController::class, 'index']);
        Route::get('/classrooms/{id}', [ClassroomController::class, 'show']);
        Route::get('/problems/{id}', [ProblemController::class, 'show']);
        Route::get('/problems/{problemId}/submissions', [SubmissionController::class, 'index']);
        Route::post('/problems/{problemId}/submissions', [SubmissionController::class, 'store']);
        Route::get('/problems/{problemId}/tutor/session', [TutorController::class, 'session']);
        Route::post('/problems/{problemId}/tutor/messages', [TutorController::class, 'storeMessage'])
            ->middleware('throttle:tutor-messages');
        Route::patch('/tutor/messages/{messageId}/feedback', [TutorController::class, 'feedback']);
    });

    Route::middleware('role:teacher')->group(function () {
        Route::post('/classrooms', [ClassroomController::class, 'store']);
        Route::post('/classrooms/{classroomId}/problems', [ProblemController::class, 'store']);
        Route::get('/classrooms/{id}/analytics', [AnalyticsController::class, 'classroomAnalytics']);
        Route::get('/classrooms/{id}/students/{studentId}/report', [AnalyticsController::class, 'studentReport']);
        Route::get('/submissions/{submissionId}/analysis', [AnalyticsController::class, 'submissionAnalysis']);
    });

    Route::middleware('role:student')->group(function () {
        Route::post('/classrooms/join', [ClassroomController::class, 'join']);
    });
});

