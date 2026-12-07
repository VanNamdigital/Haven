import { describe, expect, test } from '@jest/globals';
import {
  isAvailableAntivirusScanStatus,
  isBlockedAntivirusScanStatus,
  BLOCKED_ANTIVIRUS_SCAN_STATUSES,
} from './upload-antivirus-policy';
import { AntivirusScanStatus } from '@entities/enums';

describe('Antivirus Scan Policy - Clean files', () => {
  const cleanStatuses = [
    AntivirusScanStatus.CLEAN,
  ];

  test.each(cleanStatuses)('%s is available (not blocked)', (status) => {
    expect(isAvailableAntivirusScanStatus(status)).toBe(true);
    expect(isBlockedAntivirusScanStatus(status)).toBe(false);
    expect(BLOCKED_ANTIVIRUS_SCAN_STATUSES).not.toContain(status);
  });
});

describe('Antivirus Scan Policy - Blocked files', () => {
  const blockedStatuses = [
    AntivirusScanStatus.PENDING,
    AntivirusScanStatus.SCANNING,
    AntivirusScanStatus.INFECTED,
    AntivirusScanStatus.ERROR,
    AntivirusScanStatus.TIMEOUT,
    AntivirusScanStatus.DEFERRED,
    AntivirusScanStatus.SKIPPED,
    AntivirusScanStatus.UNSUPPORTED,
  ];

  test.each(blockedStatuses)('%s is blocked (not available)', (status) => {
    expect(isBlockedAntivirusScanStatus(status)).toBe(true);
    expect(isAvailableAntivirusScanStatus(status)).toBe(false);
    expect(BLOCKED_ANTIVIRUS_SCAN_STATUSES).toContain(status);
  });
});

describe('Antivirus Scan Policy - Blocking logic consistency', () => {
  test('no status is both blocked and available', () => {
    Object.values(AntivirusScanStatus).forEach((status) => {
      expect(isBlockedAntivirusScanStatus(status) && isAvailableAntivirusScanStatus(status)).toBe(false);
    });
  });

  test('every status is either blocked or available', () => {
    Object.values(AntivirusScanStatus).forEach((status) => {
      const blocked = isBlockedAntivirusScanStatus(status);
      const available = isAvailableAntivirusScanStatus(status);
      expect(blocked || available).toBe(true);
    });
  });

  test('blocked status list matches isBlocked implementation', () => {
    Object.values(AntivirusScanStatus).forEach((status) => {
      const inList = BLOCKED_ANTIVIRUS_SCAN_STATUSES.includes(status);
      const isBlocked = isBlockedAntivirusScanStatus(status);
      expect(isBlocked).toBe(inList);
    });
  });

  test('INFECTED files can never become available', () => {
    expect(isAvailableAntivirusScanStatus(AntivirusScanStatus.INFECTED)).toBe(false);
    expect(isBlockedAntivirusScanStatus(AntivirusScanStatus.INFECTED)).toBe(true);
  });

  test('PENDING and SCANNING are blocked but transitory', () => {
    expect(BLOCKED_ANTIVIRUS_SCAN_STATUSES).toContain(AntivirusScanStatus.PENDING);
    expect(BLOCKED_ANTIVIRUS_SCAN_STATUSES).toContain(AntivirusScanStatus.SCANNING);
    expect(isAvailableAntivirusScanStatus(AntivirusScanStatus.PENDING)).toBe(false);
    expect(isAvailableAntivirusScanStatus(AntivirusScanStatus.SCANNING)).toBe(false);
  });
});
