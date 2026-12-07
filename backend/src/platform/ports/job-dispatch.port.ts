/**
 * Injection token for dispatching background work from Drive Core without
 * depending on BullMQ or a concrete worker implementation.
 */
export const JOB_DISPATCH_PORT = Symbol('platform.job-dispatch-port');

export type JobDispatchReceipt = Readonly<{
  id: string;
}>;

export type FileProcessingJobRequest = Readonly<{
  workspaceId: string;
  fileId: string;
  versionId: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
}>;

export type AntivirusScanJobRequest = Readonly<{
  workspaceId: string;
  fileId: string;
  versionId: string;
  tempStorageKey?: string;
  reservationKey?: string;
  finalStorageKey: string;
  storageKey?: string;
  fileName: string;
  mimeType: string;
  userId: string;
  sizeBytes?: number;
  checksum?: string | null;
  scanSource?: 'temp' | 'final';
  previousVersionId?: string | null;
  delayMs?: number;
}>;

/**
 * A deliberately small dispatch surface for the two Drive lifecycle jobs
 * already issued by FilesService. Queue inspection and worker administration
 * stay outside this Core-facing port.
 */
export interface JobDispatchPort {
  enqueueFileProcessingJobs(params: FileProcessingJobRequest): Promise<readonly JobDispatchReceipt[]>;
  enqueueAntivirusScanJob(params: AntivirusScanJobRequest): Promise<JobDispatchReceipt>;
}
