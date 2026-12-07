/**
 * A stable, binary-free reference to a resource owned by a workspace.
 *
 * Business capabilities use this contract to point at Drive Core resources
 * instead of copying file contents into their own persistence model.
 */
export const RESOURCE_REFERENCE_TYPES = [
  'FILE',
  'FILE_VERSION',
  'FOLDER',
  'TRANSMITTAL',
  'PACKAGE',
  'ISSUE',
] as const;

export type ResourceReferenceType = (typeof RESOURCE_REFERENCE_TYPES)[number];

export type ResourceReference = {
  workspaceId: string;
  resourceType: ResourceReferenceType;
  resourceId: string;
};
