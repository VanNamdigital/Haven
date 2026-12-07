/**
 * Injection token for realtime fan-out. A concrete transport may publish
 * synchronously (Socket.IO) or asynchronously (a broker), hence the union
 * return type.
 */
export const REALTIME_PUBLISHER_PORT = Symbol('platform.realtime-publisher-port');

export interface RealtimePublisherPort {
  emitToUser(userId: string, event: string, payload: unknown): void | Promise<void>;
  emitToWorkspace(workspaceId: string, event: string, payload: unknown): void | Promise<void>;
  disconnectUser?(userId: string, reason?: string): void | Promise<void>;
  evictUserFromWorkspace?(userId: string, workspaceId: string, reason?: string): void | Promise<void>;
}
