@extends('layouts.guest')

@section('title', 'Create account')

@section('content')
    <form method="POST" action="{{ url('register') }}" class="stack">
        @csrf

        <label>
            Name
            <input type="text" name="name" value="{{ old('name') }}" required autofocus maxlength="100" autocomplete="name">
        </label>
        @error('name') <p class="error" role="alert">{{ $message }}</p> @enderror

        <label>
            Email
            <input type="email" name="email" value="{{ old('email') }}" required autocomplete="email">
        </label>
        @error('email') <p class="error" role="alert">{{ $message }}</p> @enderror

        <label>
            Password (min. 8 characters)
            <input type="password" name="password" required minlength="8" autocomplete="new-password">
        </label>
        @error('password') <p class="error" role="alert">{{ $message }}</p> @enderror

        <button type="submit" class="btn primary">Create account</button>
    </form>

    <p class="muted center">Already registered? <a href="{{ route('login') }}">Log in</a></p>
@endsection
