<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Models\User;
use App\Services\AccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function __construct(private readonly AccountService $accounts) {}

    /** POST /api/v1/auth/register -> 201 {user, token} */
    public function register(RegisterRequest $request): JsonResponse
    {
        $user = $this->accounts->register($request->validated());

        return response()->json([
            'user' => $this->userPayload($user),
            'token' => $this->accounts->issueToken($user),
        ], 201);
    }

    /** POST /api/v1/auth/login -> 200 {user, token} | 401 */
    public function login(LoginRequest $request): JsonResponse
    {
        $user = $this->accounts->verify($request->validated('email'), $request->validated('password'));

        if (! $user) {
            return response()->json(['message' => 'The provided credentials are incorrect.'], 401);
        }

        return response()->json([
            'user' => $this->userPayload($user),
            'token' => $this->accounts->issueToken($user),
        ]);
    }

    /** GET /api/v1/auth/me */
    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $this->userPayload($request->user())]);
    }

    /** POST /api/v1/auth/logout -> 204. Revokes the bearer token that made the call (if one was used). */
    public function logout(Request $request): Response
    {
        $token = $request->user()->currentAccessToken();

        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        }

        return response()->noContent();
    }

    /** @return array{id: int, name: string, email: string} */
    private function userPayload(User $user): array
    {
        return ['id' => $user->id, 'name' => $user->name, 'email' => $user->email];
    }
}
