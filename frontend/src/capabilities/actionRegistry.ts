import {
  isCapabilityReadable,
  isCapabilityWritable,
  type CapabilityCollection,
  type CapabilityKey,
} from './capabilityTypes';
import type { TranslationKey } from '../lib/i18n';

export type CapabilityActionOperation = 'READ' | 'WRITE';

export type PermissionCollection =
  | Readonly<Record<string, boolean>>
  | readonly string[]
  | ReadonlySet<string>;

export type SelectionRequirement<TSelection> = {
  min?: number;
  max?: number;
  predicate?: (selection: readonly TSelection[]) => boolean;
};

export type CapabilityActionContext<TSelection = unknown> = {
  capabilities: CapabilityCollection | null | undefined;
  permissions?: PermissionCollection | null;
  selection?: readonly TSelection[];
};

export type CapabilityActionDefinition<TSelection = unknown> = {
  id: string;
  /** Optional presentation text; policy evaluation itself is label-agnostic. */
  label?: string;
  labelKey?: TranslationKey;
  capability?: CapabilityKey | readonly CapabilityKey[];
  capabilityMatch?: 'all' | 'any';
  operation?: CapabilityActionOperation;
  permissions?: string | readonly string[];
  permissionMatch?: 'all' | 'any';
  selection?: SelectionRequirement<TSelection>;
  availability?: (context: CapabilityActionContext<TSelection>) => boolean;
};

export type CapabilityActionDecision = {
  available: boolean;
  reason?:
    | 'capability-disabled'
    | 'capability-read-only'
    | 'permission-denied'
    | 'selection-unavailable'
    | 'unavailable';
};

/**
 * The registry deliberately relies on the small file shape that FileManager
 * already has instead of importing its full view model. This keeps the
 * capability seam usable by a context menu as well as the bulk action bar.
 */
export type FileManagerActionSelection = {
  currentVersionId?: string | null;
  antivirusScanStatus?: string | null;
  isDeleted?: boolean;
};

function hasPermission(
  permissions: PermissionCollection | null | undefined,
  permission: string,
): boolean {
  if (!permissions) {
    return false;
  }

  if (Array.isArray(permissions)) {
    return permissions.includes(permission);
  }

  if (permissions instanceof Set) {
    return permissions.has(permission);
  }

  const permissionMap = permissions as Readonly<Record<string, boolean>>;
  return permissionMap[permission] === true;
}

function capabilityDecision<TSelection>(
  definition: CapabilityActionDefinition<TSelection>,
  context: CapabilityActionContext<TSelection>,
): CapabilityActionDecision | null {
  const keys = definition.capability
    ? Array.isArray(definition.capability)
      ? definition.capability
      : [definition.capability]
    : [];
  if (keys.length === 0) {
    return null;
  }

  const operation = definition.operation ?? 'READ';
  const checks = keys.map((key) => ({
    key,
    readable: isCapabilityReadable(context.capabilities, key),
    writable: isCapabilityWritable(context.capabilities, key),
  }));
  const allows = (check: (typeof checks)[number]): boolean =>
    operation === 'WRITE' ? check.writable : check.readable;
  const matched =
    (definition.capabilityMatch ?? 'all') === 'any' ? checks.some(allows) : checks.every(allows);

  if (matched) {
    return null;
  }

  const hasReadOnlyMatch = checks.some((check) => check.readable && !check.writable);
  return {
    available: false,
    reason:
      operation === 'WRITE' && hasReadOnlyMatch ? 'capability-read-only' : 'capability-disabled',
  };
}

function permissionsAllowed<TSelection>(
  definition: CapabilityActionDefinition<TSelection>,
  context: CapabilityActionContext<TSelection>,
): boolean {
  const required = definition.permissions
    ? Array.isArray(definition.permissions)
      ? definition.permissions
      : [definition.permissions]
    : [];
  if (required.length === 0) {
    return true;
  }

  const permitted = required.map((permission) => hasPermission(context.permissions, permission));
  return (definition.permissionMatch ?? 'all') === 'any'
    ? permitted.some(Boolean)
    : permitted.every(Boolean);
}

function selectionAllowed<TSelection>(
  requirement: SelectionRequirement<TSelection> | undefined,
  selection: readonly TSelection[],
): boolean {
  if (!requirement) {
    return true;
  }

  if (requirement.min !== undefined && selection.length < requirement.min) {
    return false;
  }
  if (requirement.max !== undefined && selection.length > requirement.max) {
    return false;
  }

  return requirement.predicate?.(selection) ?? true;
}

/**
 * Returns a render decision without performing an action.  Capability is only
 * a client-side affordance; callers must still invoke backend permission and
 * capability guards for the mutation itself.
 */
export function evaluateCapabilityAction<TSelection>(
  definition: CapabilityActionDefinition<TSelection>,
  context: CapabilityActionContext<TSelection>,
): CapabilityActionDecision {
  const byCapability = capabilityDecision(definition, context);
  if (byCapability) {
    return byCapability;
  }

  if (!permissionsAllowed(definition, context)) {
    return { available: false, reason: 'permission-denied' };
  }

  const selection = context.selection ?? [];
  if (!selectionAllowed(definition.selection, selection)) {
    return { available: false, reason: 'selection-unavailable' };
  }

  if (definition.availability && !definition.availability(context)) {
    return { available: false, reason: 'unavailable' };
  }

  return { available: true };
}

export function filterAvailableActions<
  TSelection,
  TAction extends CapabilityActionDefinition<TSelection>,
>(actions: readonly TAction[], context: CapabilityActionContext<TSelection>): TAction[] {
  return actions.filter((action) => evaluateCapabilityAction(action, context).available);
}

/**
 * FileManager actions are evaluated in both its per-file context menu and
 * selection bar. The backend remains the final authority for every mutation.
 */
export const FILE_MANAGER_BUSINESS_ACTIONS = [
  {
    id: 'start-workflow',
    labelKey: 'cde.startWorkflow',
    capability: 'workflow',
    operation: 'WRITE',
    // The existing start endpoint requires EDIT, not template management.
    permissions: 'edit',
    selection: { min: 1, max: 1 },
    availability: ({ selection = [] }) =>
      selection[0]?.currentVersionId != null &&
      selection[0]?.antivirusScanStatus === 'clean' &&
      selection[0]?.isDeleted !== true,
  },
  {
    id: 'create-transmittal',
    labelKey: 'transmittal.create',
    capability: 'transmittal',
    operation: 'WRITE',
    permissions: 'edit',
    selection: { min: 1 },
    availability: ({ selection = [] }) =>
      selection.every(
        (file) => file.antivirusScanStatus === 'clean' && file.isDeleted !== true,
      ),
  },
  {
    id: 'create-issue',
    labelKey: 'cde.createIssue',
    capability: 'issues',
    operation: 'WRITE',
    permissions: 'issue_manage',
    selection: { min: 1, max: 1 },
    // An issue can report a scan problem, so it is intentionally not gated on
    // a clean antivirus result. Deleted files cannot be issue targets.
    availability: ({ selection = [] }) => selection[0]?.isDeleted !== true,
  },
] as const satisfies readonly CapabilityActionDefinition<FileManagerActionSelection>[];

export type FileManagerBusinessAction = (typeof FILE_MANAGER_BUSINESS_ACTIONS)[number];
export type FileManagerBusinessActionId = FileManagerBusinessAction['id'];
