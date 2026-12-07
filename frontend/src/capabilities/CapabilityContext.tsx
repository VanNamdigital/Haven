import { useQuery } from '@tanstack/react-query';
import React, { createContext, useContext, useMemo } from 'react';
import { useWorkspaceStore } from '../store/workspaceStore';
import { fetchWorkspaceCapabilities } from './capabilityApi';
import {
  createLegacyCapabilityFallback,
  createRolloutDisabledLegacyCapabilities,
  type CapabilityLoadState,
  type WorkspaceCapabilitySnapshot,
} from './capabilityTypes';

export type CapabilityContextValue = WorkspaceCapabilitySnapshot & {
  status: CapabilityLoadState;
  error: Error | null;
  refresh: () => Promise<void>;
};

const FALLBACK_CONTEXT: CapabilityContextValue = {
  ...createLegacyCapabilityFallback(null),
  status: 'idle',
  error: null,
  refresh: async () => undefined,
};

const CapabilityContext = createContext<CapabilityContextValue>(FALLBACK_CONTEXT);

export function capabilityQueryKey(
  workspaceId: string,
): readonly ['workspace-capabilities', string] {
  return ['workspace-capabilities', workspaceId];
}

/**
 * Retrieves effective capabilities for one workspace.  The legacy fallback
 * keeps existing screens usable while rolling out an API that may not yet be
 * deployed; it never replaces backend authorization.
 */
export function useCapabilities(workspaceId: string | null | undefined): CapabilityContextValue {
  const hasWorkspace = Boolean(workspaceId);
  const query = useQuery({
    queryKey: hasWorkspace
      ? capabilityQueryKey(workspaceId as string)
      : ['workspace-capabilities', 'none'],
    queryFn: ({ signal }) => fetchWorkspaceCapabilities(workspaceId as string, signal),
    enabled: hasWorkspace,
    retry: false,
    // Profile/capability changes can be made by another workspace admin. Poll
    // lightly and revalidate on focus so a stale sidebar never keeps optional
    // business actions visible for the rest of a session.
    staleTime: 15_000,
    refetchInterval: hasWorkspace ? 30_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const { data, error, isPending, refetch } = query;

  return useMemo<CapabilityContextValue>(() => {
    const refresh = async (): Promise<void> => {
      await refetch();
    };

    if (!workspaceId) {
      return {
        ...createLegacyCapabilityFallback(null),
        status: 'idle',
        error: null,
        refresh,
      };
    }

    if (data && !error) {
      if (data.rollout?.enabled === false) {
        return {
          ...createRolloutDisabledLegacyCapabilities(workspaceId),
          rollout: data.rollout,
          status: 'legacy',
          error: null,
          refresh,
        };
      }
      return {
        ...data,
        status: 'ready',
        error: null,
        refresh,
      };
    }

    if (error) {
      return {
        ...createLegacyCapabilityFallback(workspaceId),
        status: 'fallback',
        error,
        refresh,
      };
    }

    return {
      ...createLegacyCapabilityFallback(workspaceId),
      status: isPending ? 'loading' : 'idle',
      error: null,
      refresh,
    };
  }, [data, error, isPending, refetch, workspaceId]);
}

type CapabilityProviderProps = {
  children: React.ReactNode;
  /** Defaults to the workspace currently selected in the shared store. */
  workspaceId?: string | null;
};

export function CapabilityProvider({
  children,
  workspaceId,
}: CapabilityProviderProps): JSX.Element {
  const selectedWorkspaceId = useWorkspaceStore((state) => state.currentWorkspaceId);
  const resolvedWorkspaceId = workspaceId === undefined ? selectedWorkspaceId : workspaceId;
  const value = useCapabilities(resolvedWorkspaceId);

  return <CapabilityContext.Provider value={value}>{children}</CapabilityContext.Provider>;
}

/**
 * Safe outside a provider so transitional/legacy component mounts preserve
 * their previous behavior.  New app roots should use CapabilityProvider.
 */
export function useCapabilityContext(): CapabilityContextValue {
  return useContext(CapabilityContext);
}
