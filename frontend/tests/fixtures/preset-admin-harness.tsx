import React from 'react';
import ReactDOM from 'react-dom/client';
import { PresetListPage } from '../../src/features/presets/PresetListPage';
import { WorkspaceManagementPanel } from '../../src/components/WorkspaceManagementPanel';
import { ToastProvider } from '../../src/components/AppFeedback';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WorkspaceAdminPanel } from '../../src/components/admin/WorkspaceAdminPanel';
import '../../src/styles/app.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.Fragment>
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <main>
          <PresetListPage />
          {new URLSearchParams(location.search).has('global') ? (
            <WorkspaceAdminPanel
              showToast={() => {}}
              onLoading={() => {}}
              onError={() => {}}
              dialog={{ prompt: async () => null, confirm: async () => false }}
            />
          ) : (
            <WorkspaceManagementPanel
              currentWorkspaceId="workspace-one"
              currentUserId="admin"
              onSelectWorkspace={() => {}}
              onOpenFiles={() => {}}
              showToast={() => {}}
              dialog={{ prompt: async () => null, confirm: async () => false }}
            />
          )}
        </main>
      </ToastProvider>
    </QueryClientProvider>
  </React.Fragment>,
);
