import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AuthProvider } from './context/AuthContext';
import { UiProvider } from './context/UiContext';
import { registerServiceWorker } from './lib/connection';
import './lib/theme';
import './styles/noteit.css';

registerServiceWorker();

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <AuthProvider>
            <UiProvider>
                <App />
            </UiProvider>
        </AuthProvider>
    </StrictMode>,
);
