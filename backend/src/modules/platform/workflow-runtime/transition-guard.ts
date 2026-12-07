import type { TransitionGuard } from '../presets/preset-types';
import type { TransitionRequest } from './workflow-runtime.types';

export async function evaluateTransitionGuard(
  guard: TransitionGuard,
  req: TransitionRequest,
  approvalComplete: (resourceId: string) => Promise<boolean> = async () => false,
): Promise<boolean> {
  switch (guard.type) {
    case 'reason_required':
      return typeof req.reason === 'string' && req.reason.trim().length >= 3;
    case 'metadata_required': {
      const keys = guard.config?.keys;
      if (!Array.isArray(keys) || keys.length === 0 || keys.some((key) => typeof key !== 'string')) return false;
      return keys.every((key) => {
        const value = req.metadata[key];
        return value !== undefined && value !== null
          && (typeof value !== 'string' || value.trim() !== '')
          && (!Array.isArray(value) || value.length > 0);
      });
    }
    case 'metadata_value': {
      const key = guard.config?.key;
      if (typeof key !== 'string' || !key) return false;
      const value = req.metadata[key];
      if (typeof value !== 'string' || value.trim() === '') return false;
      const values = guard.config?.values;
      const pattern = guard.config?.pattern;
      if (values === undefined && pattern === undefined) return false;
      if (values !== undefined && (!Array.isArray(values) || !values.includes(value))) return false;
      if (pattern !== undefined) {
        if (typeof pattern !== 'string') return false;
        try {
          if (!new RegExp(pattern).test(value)) return false;
        } catch {
          return false;
        }
      }
      return true;
    }
    case 'approval_complete':
      return approvalComplete(req.fileId);
    case 'role': {
      const roles = (guard.config?.roles as string[] | undefined) ?? [];
      if (roles.length === 0) return true;
      const actorRoles = req.actorRoles ?? [];
      return roles.some((role) => actorRoles.includes(role));
    }
    case 'custom':
      return guard.config?.allowed !== false;
    default:
      return false;
  }
}
