<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        RateLimiter::for('tutor-messages', function (Request $request): array {
            $key = (string) ($request->attributes->get('supabase_user_id') ?: $request->ip());

            return [
                Limit::perMinute(15)->by("tutor-min:{$key}"),
                Limit::perHour(60)->by("tutor-hour:{$key}"),
            ];
        });

        RateLimiter::for('mobile-quiz-generate', function (Request $request): array {
            $key = (string) ($request->attributes->get('supabase_user_id') ?: $request->ip());

            return [
                Limit::perMinute(10)->by("mobile-quiz-min:{$key}"),
                Limit::perHour(40)->by("mobile-quiz-hour:{$key}"),
            ];
        });
    }
}
