<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class StaticApiKeyMiddleware
{
    /**
     * Handle an incoming request.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  \Closure  $next
     * @return mixed
     */
    public function handle(Request $request, Closure $next): mixed
    {
        $validKey = config('services.article_api.key');

        // Fail closed when API key is not configured
        if (!is_string($validKey) || $validKey === '') {
            return response()->json([
                'status' => 'error',
                'message' => 'API key authentication is not configured',
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        // Accept API key only via HTTP headers (never query parameters, which leak into logs)
        $providedKey = $request->header('X-API-Key')
            ?? $request->header('X-Api-Key')
            ?? $request->bearerToken()
            ?? $request->header('api-key');

        if (!is_string($providedKey) || $providedKey === '' || !hash_equals($validKey, $providedKey)) {
            return response()->json([
                'status' => 'error',
                'message' => 'Unauthorized: Invalid or missing API key',
            ], Response::HTTP_UNAUTHORIZED);
        }

        return $next($request);
    }
}
