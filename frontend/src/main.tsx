import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth';
import { App } from './App';
import { PublicSharePage } from './components/PublicSharePage';
import { DialogProvider, ToastProvider } from './components/AppFeedback';
import { CapabilityProvider } from './capabilities/CapabilityContext';
import { I18nProvider } from './lib/i18n';
import './styles/app.css';

const queryClient = new QueryClient();
const publicShareMatch = window.location.pathname.match(/^\/public\/([^/]+)\/?$/);
const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

if (publicShareMatch?.[1]) {
  root.render(<PublicSharePage token={publicShareMatch[1]} />);
} else {
  root.render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CapabilityProvider>
            <ToastProvider>
              <DialogProvider>
                <I18nProvider>
                  <App />
                </I18nProvider>
              </DialogProvider>
            </ToastProvider>
          </CapabilityProvider>
        </AuthProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  );
}
