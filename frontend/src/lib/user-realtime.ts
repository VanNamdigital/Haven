import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { api } from './api';
import { useAuth } from './auth';
import type { Notification } from './types';

export function useNotificationRealtime(onNotification: (notification: Notification) => void): void {
  const { authenticated, token } = useAuth();

  useEffect(() => {
    if (!authenticated || !token) return undefined;

    const socket = io(String(api.defaults.baseURL ?? window.location.origin), {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelayMax: 5000,
      timeout: 10000,
      transports: ['websocket', 'polling'],
    });
    const handleNotification = (payload: Notification): void => {
      if (payload && typeof payload.id === 'string' && typeof payload.type === 'string') {
        onNotification(payload);
      }
    };

    socket.on('notification.created', handleNotification);
    return () => {
      socket.off('notification.created', handleNotification);
      socket.disconnect();
    };
  }, [authenticated, onNotification, token]);
}
