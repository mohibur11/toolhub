import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-bengali';
import './index.css';
import App from './App';
import { AuthProvider } from './state/auth';
import { PrefsProvider } from './state/prefs';
import { ToastProvider } from './components/toast';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PrefsProvider>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </PrefsProvider>
  </StrictMode>,
);
