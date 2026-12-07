import type { RuleViolation } from '../rules/rule-types';

export type TransitionRequest = {
  fileId: string;
  fromState: string;
  toState: string;
  actorId: string;
  metadata: Record<string, unknown>;
  actorRoles?: string[];
  reason?: string;
};

export type TransitionResult = {
  allowed: boolean;
  newFileStateKey: string | null;
  violations: RuleViolation[];
  actionsTriggered: string[];
};
