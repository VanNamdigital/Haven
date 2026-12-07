import { useEffect, useMemo, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api } from './api';
import { useAuth } from './auth';

type RealtimePayload = {
  workspaceId?: string;
  [key: string]: unknown;
};

type WorkspaceRealtimeOptions = {
  workspaceId: string | null;
  events: readonly string[];
  onEvent: (event: string, payload: RealtimePayload) => void;
  enabled?: boolean;
};

const runtimeConfig = (window as Window & { __DMS_CONFIG__?: Record<string, string> }).__DMS_CONFIG__ ?? {};
const debugRealtime = import.meta.env.DEV || runtimeConfig.DEBUG_REALTIME === 'true';

export function useWorkspaceRealtime({
  workspaceId,
  events,
  onEvent,
  enabled = true,
}: WorkspaceRealtimeOptions): void {
  const { authenticated, token } = useAuth();
  const onEventRef = useRef(onEvent);
  const eventsKey = useMemo(() => [...events].sort().join('|'), [events]);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled || !workspaceId || !authenticated || !token) {
      return undefined;
    }

    const socket: Socket = io(String(api.defaults.baseURL ?? window.location.origin), {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelayMax: 5000,
      timeout: 10000,
      transports: ['websocket', 'polling'],
    });

    const joinWorkspace = (): void => {
      socket.emit('workspace:join', { workspaceId });
    };

    const logRealtimeError = (event: string, payload: unknown): void => {
      if (debugRealtime) {
        console.debug('[Realtime]', event, payload);
      }
    };

    socket.on('connect', joinWorkspace);
    socket.on('connected', joinWorkspace);
    socket.on('connect_error', (error) => logRealtimeError('connect_error', error.message));
    socket.on('workspace:error', (payload) => logRealtimeError('workspace:error', payload));

    const eventNames = [...new Set(events)];
    eventNames.forEach((event) => {
      socket.on(event, (payload: RealtimePayload) => {
        if (payload?.workspaceId && payload.workspaceId !== workspaceId) {
          return;
        }
        onEventRef.current(event, payload);
      });
    });

    return () => {
      socket.emit('workspace:leave', { workspaceId });
      eventNames.forEach((event) => socket.off(event));
      socket.off('connect', joinWorkspace);
      socket.off('connected', joinWorkspace);
      socket.off('connect_error');
      socket.off('workspace:error');
      socket.disconnect();
    };
  }, [authenticated, enabled, events, eventsKey, token, workspaceId]);
}
