import ReactDOM from 'react-dom/client';
import { DialogProvider } from '../../src/components/AppFeedback';
import { InformationManagementPanel } from '../../src/features/presets/InformationManagementPanel';
import '../../src/styles/app.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CapabilityProvider } from '../../src/capabilities/CapabilityContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <CapabilityProvider workspaceId="workspace">
      <DialogProvider>
        <main className="mx-auto min-h-dvh max-w-7xl p-4 sm:p-6">
          <InformationManagementPanel workspaceId="workspace" />
        </main>
      </DialogProvider>
    </CapabilityProvider>
  </QueryClientProvider>,
);
