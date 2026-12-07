import { describe, expect, it } from '@jest/globals';
import { AntivirusScanStatus } from '@entities/enums';
import {
  AVAILABLE_ANTIVIRUS_SCAN_STATUSES,
  BLOCKED_ANTIVIRUS_SCAN_STATUSES,
  isAvailableAntivirusScanStatus,
  isBlockedAntivirusScanStatus,
} from './upload-antivirus-policy';

describe('upload antivirus policy', () => {
  it('defines which antivirus states are usable by preview, download and collaboration gates', () => {
    expect(AVAILABLE_ANTIVIRUS_SCAN_STATUSES).toEqual([
      AntivirusScanStatus.CLEAN,
    ]);

    for (const status of [AntivirusScanStatus.CLEAN]) {
      expect(isAvailableAntivirusScanStatus(status)).toBe(true);
    }

    for (const status of [
      AntivirusScanStatus.PENDING,
      AntivirusScanStatus.SCANNING,
      AntivirusScanStatus.DEFERRED,
      AntivirusScanStatus.INFECTED,
      AntivirusScanStatus.ERROR,
      AntivirusScanStatus.TIMEOUT,
      AntivirusScanStatus.SKIPPED,
      AntivirusScanStatus.UNSUPPORTED,
    ]) {
      expect(isAvailableAntivirusScanStatus(status)).toBe(false);
    }
  });

  it('defines which antivirus states block all operations', () => {
    expect(BLOCKED_ANTIVIRUS_SCAN_STATUSES).toEqual([
      AntivirusScanStatus.PENDING,
      AntivirusScanStatus.SCANNING,
      AntivirusScanStatus.INFECTED,
      AntivirusScanStatus.ERROR,
      AntivirusScanStatus.TIMEOUT,
      AntivirusScanStatus.DEFERRED,
      AntivirusScanStatus.SKIPPED,
      AntivirusScanStatus.UNSUPPORTED,
    ]);

    for (const status of BLOCKED_ANTIVIRUS_SCAN_STATUSES) {
      expect(isBlockedAntivirusScanStatus(status)).toBe(true);
    }

    for (const status of [AntivirusScanStatus.CLEAN]) {
      expect(isBlockedAntivirusScanStatus(status)).toBe(false);
    }
  });
  it('blocks unknown persisted scan states', () => {
    expect(isAvailableAntivirusScanStatus('unknown' as AntivirusScanStatus)).toBe(false);
    expect(isBlockedAntivirusScanStatus('unknown' as AntivirusScanStatus)).toBe(true);
  });
});
