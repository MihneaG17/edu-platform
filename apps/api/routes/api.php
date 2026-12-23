<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AnalyticsController;
use App\Http\Controllers\AssignmentController;
use App\Http\Controllers\CatalogController;
use App\Http\Controllers\ClassroomController;
use App\Http\Controllers\ClassroomMaterialController;
use App\Http\Controllers\MobileQuizController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\ProblemController;
use App\Http\Controllers\ProfileController;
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
    Route::get('/me', [ProfileController::class, 'show']);
    Route::patch('/me', [ProfileController::class, 'update']);

    Route::middleware('role:student,teacher')->group(function () {
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::get('/catalog', [CatalogController::class, 'index']);
        Route::get('/catalog/lessons/{slug}', [CatalogController::class, 'lesson']);
        Route::get('/catalog/problems', [CatalogController::class, 'problems']);

        Route::get('/classrooms', [ClassroomController::class, 'index']);
        Route::get('/classrooms/{id}', [ClassroomController::class, 'show']);
        Route::get('/classrooms/{id}/assignments', [AssignmentController::class, 'index']);
        Route::get('/classrooms/{id}/materials', [ClassroomMaterialController::class, 'index']);

        Route::get('/problems/{id}', [ProblemController::class, 'show']);
        Route::get('/problems/{problemId}/submissions', [SubmissionController::class, 'index']);
        Route::post('/problems/{problemId}/run', [SubmissionController::class, 'run']);
        Route::post('/problems/{problemId}/submissions', [SubmissionController::class, 'store']);
        Route::get('/problems/{problemId}/tutor/session', [TutorController::class, 'session']);
        Route::post('/problems/{problemId}/tutor/messages', [TutorController::class, 'storeMessage'])
            ->middleware('throttle:tutor-messages');
        Route::patch('/tutor/messages/{messageId}/feedback', [TutorController::class, 'feedback']);
    });

    Route::middleware('role:teacher')->group(function () {
        Route::post('/classrooms', [ClassroomController::class, 'store']);
        Route::delete('/classrooms/{id}', [ClassroomController::class, 'destroy']);
        Route::delete('/classrooms/{id}/students/{studentId}', [ClassroomController::class, 'removeStudent']);
        Route::post('/classrooms/{classroomId}/problems', [ProblemController::class, 'store']);
        Route::put('/problems/{id}', [ProblemController::class, 'update']);
        Route::delete('/problems/{id}', [ProblemController::class, 'destroy']);

        Route::post('/classrooms/{id}/assignments', [AssignmentController::class, 'store']);
        Route::patch('/assignments/{id}', [AssignmentController::class, 'update']);
        Route::delete('/assignments/{id}', [AssignmentController::class, 'destroy']);

        Route::post('/classrooms/{id}/materials', [ClassroomMaterialController::class, 'store']);
        Route::delete('/classrooms/{id}/materials/{materialId}', [ClassroomMaterialController::class, 'destroy']);

        Route::get('/classrooms/{id}/analytics', [AnalyticsController::class, 'classroomAnalytics']);
        Route::get('/classrooms/{id}/students/{studentId}/report', [AnalyticsController::class, 'studentReport']);
        Route::get('/submissions/{submissionId}/analysis', [AnalyticsController::class, 'submissionAnalysis']);
    });

    Route::middleware('role:student')->group(function () {
        Route::post('/classrooms/join', [ClassroomController::class, 'join']);

        Route::get('/mobile/profile-summary', [MobileQuizController::class, 'profileSummary']);
        Route::get('/mobile/daily-quiz', [MobileQuizController::class, 'dailyQuiz'])
            ->middleware('throttle:mobile-quiz-generate');
        Route::post('/mobile/daily-quiz/{quizId}/answer', [MobileQuizController::class, 'submitAnswer']);
        Route::get('/mobile/quizzes/history', [MobileQuizController::class, 'history']);
        Route::get('/mobile/quizzes/{quizId}', [MobileQuizController::class, 'show']);
    });
});

