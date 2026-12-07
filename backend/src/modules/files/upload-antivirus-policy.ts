import { AntivirusScanStatus } from '@entities/enums';

export const AVAILABLE_ANTIVIRUS_SCAN_STATUSES: readonly AntivirusScanStatus[] = [
  AntivirusScanStatus.CLEAN,
];

export const BLOCKED_ANTIVIRUS_SCAN_STATUSES: readonly AntivirusScanStatus[] = [
  AntivirusScanStatus.PENDING,
  AntivirusScanStatus.SCANNING,
  AntivirusScanStatus.INFECTED,
  AntivirusScanStatus.ERROR,
  AntivirusScanStatus.TIMEOUT,
  AntivirusScanStatus.DEFERRED,
  AntivirusScanStatus.SKIPPED,
  AntivirusScanStatus.UNSUPPORTED,
];

export function isAvailableAntivirusScanStatus(status: AntivirusScanStatus): boolean {
  return AVAILABLE_ANTIVIRUS_SCAN_STATUSES.includes(status);
}

export function isBlockedAntivirusScanStatus(status: AntivirusScanStatus): boolean {
  return !isAvailableAntivirusScanStatus(status);
}
