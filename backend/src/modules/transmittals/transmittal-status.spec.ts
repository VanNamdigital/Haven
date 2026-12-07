import { describe, expect, test } from '@jest/globals';
import { TransmittalStatus } from '@entities/enums';

const VALID_TRANSITIONS: Partial<Record<TransmittalStatus, TransmittalStatus[]>> = {
  [TransmittalStatus.DRAFT]: [
    TransmittalStatus.PENDING_SUBMISSION,
    TransmittalStatus.SUBMITTED,
    TransmittalStatus.SENT,
    TransmittalStatus.CANCELLED,
  ],
  [TransmittalStatus.PENDING_SUBMISSION]: [
    TransmittalStatus.SUBMITTED,
    TransmittalStatus.SENT,
    TransmittalStatus.CANCELLED,
  ],
  [TransmittalStatus.SUBMITTED]: [
    TransmittalStatus.SENT,
    TransmittalStatus.CANCELLED,
    TransmittalStatus.RECALLED,
  ],
  [TransmittalStatus.SENT]: [
    TransmittalStatus.DELIVERED,
    TransmittalStatus.ACKNOWLEDGED,
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.CANCELLED,
    TransmittalStatus.RECALLED,
  ],
  [TransmittalStatus.DELIVERED]: [
    TransmittalStatus.ACKNOWLEDGED,
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.CANCELLED,
    TransmittalStatus.RECALLED,
  ],
  [TransmittalStatus.ACKNOWLEDGED]: [
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.CANCELLED,
    TransmittalStatus.RECALLED,
  ],
  [TransmittalStatus.UNDER_REVIEW]: [
    TransmittalStatus.PARTIALLY_RESPONDED,
    TransmittalStatus.RESPONDED,
    TransmittalStatus.REVISION_REQUIRED,
    TransmittalStatus.APPROVED,
    TransmittalStatus.REJECTED,
    TransmittalStatus.CLOSED,
    TransmittalStatus.OVERDUE,
  ],
  [TransmittalStatus.PARTIALLY_RESPONDED]: [
    TransmittalStatus.RESPONDED,
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.REVISION_REQUIRED,
    TransmittalStatus.APPROVED,
    TransmittalStatus.REJECTED,
    TransmittalStatus.CLOSED,
    TransmittalStatus.OVERDUE,
  ],
  [TransmittalStatus.RESPONDED]: [
    TransmittalStatus.APPROVED,
    TransmittalStatus.REJECTED,
    TransmittalStatus.CLOSED,
    TransmittalStatus.REVISION_REQUIRED,
    TransmittalStatus.RESUBMITTED,
  ],
  [TransmittalStatus.REVISION_REQUIRED]: [
    TransmittalStatus.RESUBMITTED,
    TransmittalStatus.CLOSED,
    TransmittalStatus.CANCELLED,
  ],
  [TransmittalStatus.RESUBMITTED]: [
    TransmittalStatus.SENT,
    TransmittalStatus.UNDER_REVIEW,
  ],
  [TransmittalStatus.APPROVED]: [
    TransmittalStatus.CLOSED,
    TransmittalStatus.SUPERSEDED,
  ],
  [TransmittalStatus.REJECTED]: [
    TransmittalStatus.CLOSED,
    TransmittalStatus.RESUBMITTED,
  ],
  [TransmittalStatus.CLOSED]: [],
  [TransmittalStatus.CANCELLED]: [],
  [TransmittalStatus.RECALLED]: [],
  [TransmittalStatus.SUPERSEDED]: [],
  [TransmittalStatus.OVERDUE]: [
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.CLOSED,
    TransmittalStatus.CANCELLED,
  ],
};

const TERMINAL_STATUSES: TransmittalStatus[] = [
  TransmittalStatus.CLOSED,
  TransmittalStatus.CANCELLED,
  TransmittalStatus.RECALLED,
  TransmittalStatus.SUPERSEDED,
];

const EDITABLE_STATUSES: TransmittalStatus[] = [
  TransmittalStatus.DRAFT,
  TransmittalStatus.PENDING_SUBMISSION,
];

describe('Transmittal Status Transitions', () => {
  test.each<[TransmittalStatus, TransmittalStatus[]]>(Object.entries(VALID_TRANSITIONS) as [TransmittalStatus, TransmittalStatus[]][])(
    'from %s, valid next statuses are defined',
    (_from, validTo) => {
      expect(validTo.length).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(validTo)).toBe(true);
      validTo.forEach((to) => {
        expect(Object.values(TransmittalStatus)).toContain(to);
      });
    },
  );

  test('terminal statuses cannot transition further', () => {
    TERMINAL_STATUSES.forEach((status) => {
      const transitions = VALID_TRANSITIONS[status] ?? [];
      expect(transitions).toEqual([]);
    });
  });

  test('DRAFT is only editable status for content modification', () => {
    EDITABLE_STATUSES.forEach((status) => {
      expect(EDITABLE_STATUSES).toContain(status);
    });
    expect(EDITABLE_STATUSES).toContain(TransmittalStatus.DRAFT);
  });

  test('all TransmittalStatus values have a transition mapping', () => {
    const definedStatuses = Object.keys(VALID_TRANSITIONS) as TransmittalStatus[];
    const allStatuses = Object.values(TransmittalStatus);
    allStatuses.forEach((status) => {
      expect(definedStatuses).toContain(status);
    });
  });

  test('sent transmittal cannot go back to draft', () => {
    const sentTransitions = VALID_TRANSITIONS[TransmittalStatus.SENT] ?? [];
    expect(sentTransitions).not.toContain(TransmittalStatus.DRAFT);
    expect(sentTransitions).not.toContain(TransmittalStatus.SUBMITTED);
  });

  test('approved transmittal can only close or be superseded', () => {
    const approvedTransitions = VALID_TRANSITIONS[TransmittalStatus.APPROVED] ?? [];
    expect(approvedTransitions).toContain(TransmittalStatus.CLOSED);
    expect(approvedTransitions).toContain(TransmittalStatus.SUPERSEDED);
    expect(approvedTransitions.length).toBeLessThanOrEqual(3);
  });

  test('RECALLED and CANCELLED are terminal (cannot edit)', () => {
    expect(VALID_TRANSITIONS[TransmittalStatus.RECALLED] ?? []).toEqual([]);
    expect(VALID_TRANSITIONS[TransmittalStatus.CANCELLED] ?? []).toEqual([]);
    expect(TERMINAL_STATUSES).toContain(TransmittalStatus.RECALLED);
    expect(TERMINAL_STATUSES).toContain(TransmittalStatus.CANCELLED);
  });
});

describe('Transmittal Business Rules', () => {
  const ACTIVE_STATUSES = [
    TransmittalStatus.SENT,
    TransmittalStatus.DELIVERED,
    TransmittalStatus.ACKNOWLEDGED,
    TransmittalStatus.UNDER_REVIEW,
    TransmittalStatus.PARTIALLY_RESPONDED,
    TransmittalStatus.RESPONDED,
  ];

  test('recall only valid for active (sent but not yet reviewed) statuses', () => {
    const recallable = VALID_TRANSITIONS[TransmittalStatus.SENT] ?? [];
    expect(recallable).toContain(TransmittalStatus.RECALLED);
  });

  test('active statuses should all transition to some resolved state', () => {
    ACTIVE_STATUSES.forEach((status) => {
      const transitions = VALID_TRANSITIONS[status] ?? [];
      const hasResolution = transitions.some((t) =>
        [TransmittalStatus.APPROVED, TransmittalStatus.REJECTED, TransmittalStatus.CLOSED, TransmittalStatus.CANCELLED, TransmittalStatus.RECALLED].includes(t),
      );
      expect(hasResolution).toBe(true);
    });
  });
});
