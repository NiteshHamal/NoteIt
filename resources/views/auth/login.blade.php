@extends('layouts.guest')

@section('title', 'Log in')

@section('content')
    <form method="POST" action="{{ url('login') }}" class="stack">
        @csrf

        <label>
            Email
            <input type="email" name="email" value="{{ old('email') }}" required autofocus autocomplete="email">
        </label>
        @error('email') <p class="error" role="alert">{{ $message }}</p> @enderror

        <label>
            Password
            <input type="password" name="password" required autocomplete="current-password">
        </label>
        @error('password') <p class="error" role="alert">{{ $message }}</p> @enderror

        <label class="inline">
            <input type="checkbox" name="remember" value="1"> Remember me
        </label>

        <button type="submit" class="btn primary">Log in</button>
    </form>

    <p class="muted center">No account? <a href="{{ route('register') }}">Create one</a></p>
@endsection
