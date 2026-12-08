<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Guards /api/internal/v1 (service-to-service calls from noteit-services) with a shared bearer token.
 * With no token configured the internal API is switched off (404), so it can never be open by accident.
 */
class AuthenticateInternalService
{
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('noteit.internal.token');

        if ($expected === '') {
            abort(404);
        }

        $given = (string) $request->bearerToken();

        if ($given === '' || ! hash_equals($expected, $given)) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        return $next($request);
    }
}
