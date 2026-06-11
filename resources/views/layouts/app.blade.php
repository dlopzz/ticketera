<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>@yield('title', 'Time Tracker')</title>
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <link rel="stylesheet" href="{{ asset('css/app.css') }}">
    @stack('styles')
</head>
<body>

    <!-- Sidebar backdrop -->
    <div class="nav-backdrop" id="nav-backdrop" onclick="closeNav()"></div>

    <!-- Sidebar -->
    <aside class="sidebar" id="sidebar">
        <div class="sidebar-header">
            <span class="sidebar-title">Time Tracker</span>
            <button class="sidebar-close" onclick="closeNav()">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        </div>
        <nav class="sidebar-nav">
            <a href="{{ url('/') }}" class="sidebar-link {{ request()->is('/') ? 'active' : '' }}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <polyline points="12 6 12 12 16 14"/>
                </svg>
                Timer
            </a>
            <a href="{{ url('/reportes') }}" class="sidebar-link {{ request()->is('reportes') ? 'active' : '' }}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="20" x2="18" y2="10"/>
                    <line x1="12" y1="20" x2="12" y2="4"/>
                    <line x1="6" y1="20" x2="6" y2="14"/>
                </svg>
                Reportes
            </a>
        </nav>
    </aside>

    <!-- Top nav bar -->
    <header class="app-header">
        <button class="hamburger" onclick="openNav()">
            <span></span>
            <span></span>
            <span></span>
        </button>
        <span class="app-name">Time Tracker</span>
    </header>

    <main class="app-main">
        @yield('content')
    </main>

    <script src="{{ asset('js/nav.js') }}"></script>
    @stack('scripts')
</body>
</html>
