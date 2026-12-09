{{-- Sets data-theme before the first paint so a dark page never flashes white. Choice lives in localStorage. --}}
<meta name="color-scheme" content="light dark">
<script>
    (function () {
        var choice = 'system';
        try { choice = localStorage.getItem('noteit.theme') || 'system'; } catch (e) {}
        var dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    })();
</script>
