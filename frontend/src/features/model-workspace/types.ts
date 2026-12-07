export type ModelWorkspaceMode = 'view' | 'coordinate' | 'progress';

export type ModelObjectSelection = {
  id: string;
  name: string;
  type: string;
} | null;

export type ModelProgressStatus =
  | 'planned'
  | 'in_progress'
  | 'completed'
  | 'delayed'
  | 'blocked';

export type ModelProgressHighlight = {
  objectSetId: string;
  status: ModelProgressStatus;
  objectIds: string[];
  color: [number, number, number];
};

export type ModelObjectSet = {
  id: string;
  workspaceId: string;
  fileId: string;
  fileVersionId?: string | null;
  name: string;
  description: string;
  objectIds: string[];
  objectCount: number;
  filterJson?: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type ModelProgressEvent = {
  id: string;
  workspaceId: string;
  fileId: string;
  fileVersionId?: string | null;
  objectSetId: string;
  objectSetName?: string | null;
  objectIds?: string[];
  status: ModelProgressStatus;
  effectiveDate: string;
  plannedStart?: string | null;
  plannedEnd?: string | null;
  actualStart?: string | null;
  actualEnd?: string | null;
  percentComplete?: number | null;
  weight: number;
  note: string;
  createdBy: string;
  createdAt: string;
};

export type ModelProgressSnapshot = {
  id: string;
  workspaceId: string;
  fileId: string;
  fileVersionId?: string | null;
  snapshotDate: string;
  completedPercent: number;
  objectCount: number;
  statusCounts: Record<string, number>;
  generatedBy: string;
  createdAt: string;
};
