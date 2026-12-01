import React from 'react';
import ReactDOM from 'react-dom/client';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { persistOptions, queryClient } from './api/queryClient';
import { AuthProvider, readUser } from './auth/AuthContext';
import { ToastProvider } from './components/Toast';
import { finishRedirectSignIn } from './google/auth';
// Listens for Chrome's "can install" signal from the start (it can come before the first screen is drawn).
import './lib/install';
import { loadAccount } from './offline/runtime';
import { initPlatform, platformReady } from './platform';
// Inter ships with the app (not from Google Fonts), so text looks right offline too.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './index.css';

// Google's sign-in answer arrives after "#" in the address, where the router keeps its routes: handle it first.
const redirect = finishRedirectSignIn();

// Ask the browser to keep this site's storage (the waiting changes and cached groups) even when space is low.
void navigator.storage?.persist?.().catch(() => undefined);

async function start() {
  await initPlatform();
  // The last account's waiting changes are loaded before anything is drawn, so they never flicker in.
  const user = readUser();
  if (user) await loadAccount(user.email);
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <ToastProvider>
          <AuthProvider redirect={redirect}>
            <HashRouter>
              <App />
            </HashRouter>
          </AuthProvider>
        </ToastProvider>
      </PersistQueryClientProvider>
    </React.StrictMode>,
  );
  requestAnimationFrame(() => setTimeout(platformReady, 0));
}

void start();
