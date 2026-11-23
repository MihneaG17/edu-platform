<?php

namespace App\Http\Middleware;

use Closure;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class VerifySupabaseJwt
{
    /**
     * Validate the Supabase access token from the Authorization Bearer header.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $token = $request->bearerToken();

        if (!$token) {
            return response()->json(['message' => 'Missing bearer token.'], 401);
        }

        try {
            $alg = $this->extractAlgorithm($token);

            if ($alg === 'HS256') {
                $jwtSecret = (string) config('supabase.jwt_secret');

                if ($jwtSecret === '') {
                    return response()->json(['message' => 'Supabase JWT secret is not configured.'], 500);
                }

                $decoded = JWT::decode($token, new Key($jwtSecret, 'HS256'));
            } else {
                $keys = $this->getJwksKeys();
                $decoded = JWT::decode($token, $keys);
            }
        } catch (Throwable $e) {
            return response()->json(['message' => 'Invalid or expired token.'], 401);
        }

        if (empty($decoded->sub)) {
            return response()->json(['message' => 'Token missing subject claim.'], 401);
        }

        $request->attributes->set('supabase_user_id', $decoded->sub);
        $request->attributes->set('supabase_jwt', $decoded);

        return $next($request);
    }

    private function extractAlgorithm(string $token): ?string
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }

        $header = json_decode(JWT::urlsafeB64Decode($parts[0]), true);

        return is_array($header) ? ($header['alg'] ?? null) : null;
    }

    /**
     * Fetch and cache the public JWKS keys from Supabase.
     *
     * @return array<string, Key>
     */
    private function getJwksKeys(): array
    {
        $supabaseUrl = rtrim((string) config('supabase.url'), '/');

        if ($supabaseUrl === '') {
            throw new \RuntimeException('SUPABASE_URL is not configured.');
        }

        $jwks = Cache::remember('supabase_jwks', now()->addHour(), function () use ($supabaseUrl) {
            $response = Http::timeout(5)->get("{$supabaseUrl}/auth/v1/.well-known/jwks.json");
            $response->throw();

            return $response->json();
        });

        return JWK::parseKeySet($jwks);
    }
}