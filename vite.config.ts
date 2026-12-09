import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API runs separately (noteit-services, http://localhost:8001). In development the Vite server forwards
// /api and /sanctum to it, so the browser sees one origin and Sanctum's session cookie just works.
const api = process.env.NOTEIT_API ?? 'http://localhost:8001';

export default defineConfig({
    plugins: [react()],
    server: {
        port: 5180,
        strictPort: true,
        proxy: {
            '/api': { target: api },
            '/sanctum': { target: api },
        },
    },
    preview: {
        port: 5180,
        proxy: {
            '/api': { target: api },
            '/sanctum': { target: api },
        },
    },
    test: {
        environment: 'jsdom',
    },
});
