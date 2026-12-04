<?php

namespace App\Http\Middleware;

use App\Models\Profile;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $userId = $request->attributes->get('supabase_user_id');

        if (!$userId) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $profile = Profile::find($userId);

        if (!$profile) {
            return response()->json(['message' => 'Profile not found.'], 404);
        }

        if (!in_array($profile->role, $roles, true)) {
            return response()->json(['message' => 'Forbidden for your role.'], 403);
        }

        $request->attributes->set('profile', $profile);

        return $next($request);
    }
}