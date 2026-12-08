/** Domain-neutral lifecycle protection supplied by the active project policy. */
export const FILE_POLICY_PORT = Symbol('FILE_POLICY_PORT');
export interface FilePolicyPort {
  canAccess?(fileId: string, workspaceId: string, actorId?: string): Promise<boolean>;
  visibilityCondition?(fileAlias: string, actorParameter: string): string;
  assertWritable(file: { id: string; workspaceId: string; stateKey: string | null }): Promise<void>;
}
