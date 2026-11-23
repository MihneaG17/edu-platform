<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Models\Profile;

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
});

