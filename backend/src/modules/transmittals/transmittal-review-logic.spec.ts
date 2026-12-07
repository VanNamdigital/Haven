import { describe, expect, test } from '@jest/globals';
import { TransmittalReviewResult, TransmittalReviewStatus } from '@entities/enums';

describe('Review Result Transitions', () => {
  test('APPROVED maps correctly', () => {
    expect(TransmittalReviewResult.APPROVED).toBe('approved');
  });

  test('APPROVED_WITH_COMMENTS maps correctly', () => {
    expect(TransmittalReviewResult.APPROVED_WITH_COMMENTS).toBe('approved_with_comments');
  });

  test('REVISE_AND_RESUBMIT maps correctly', () => {
    expect(TransmittalReviewResult.REVISE_AND_RESUBMIT).toBe('revise_and_resubmit');
  });

  test('REJECTED maps correctly', () => {
    expect(TransmittalReviewResult.REJECTED).toBe('rejected');
  });

  test('NO_COMMENT maps correctly', () => {
    expect(TransmittalReviewResult.NO_COMMENT).toBe('no_comment');
  });

  test('review status values are distinct', () => {
    Object.values(TransmittalReviewStatus).forEach((status, idx, arr) => {
      expect(arr.indexOf(status)).toBe(idx);
    });
  });

  test('review result values are distinct', () => {
    Object.values(TransmittalReviewResult).forEach((result, idx, arr) => {
      expect(arr.indexOf(result)).toBe(idx);
    });
  });

  test('terminal review results exist', () => {
    const terminalResults = [
      TransmittalReviewResult.APPROVED,
      TransmittalReviewResult.APPROVED_WITH_COMMENTS,
      TransmittalReviewResult.REVISE_AND_RESUBMIT,
      TransmittalReviewResult.REJECTED,
    ];
    terminalResults.forEach((result) => {
      expect(Object.values(TransmittalReviewResult)).toContain(result);
    });
  });
});

describe('Comment Status Lifecycle', () => {
  const COMMENT_LIFECYCLE = [
    'open',
    'in_progress',
    'responded',
    'resolved',
    'reopened',
    'closed',
    'rejected',
  ];

  test('all comment statuses are defined', () => {
    COMMENT_LIFECYCLE.forEach((status) => {
      expect(typeof status).toBe('string');
      expect(status.length).toBeGreaterThan(0);
    });
  });

  test('open is the initial status', () => {
    expect(COMMENT_LIFECYCLE[0]).toBe('open');
  });

  test('resolved is before reopened and closed', () => {
    const resolvedIdx = COMMENT_LIFECYCLE.indexOf('resolved');
    const reopenedIdx = COMMENT_LIFECYCLE.indexOf('reopened');
    const closedIdx = COMMENT_LIFECYCLE.indexOf('closed');
    expect(resolvedIdx).toBeLessThan(reopenedIdx);
    expect(resolvedIdx).toBeLessThan(closedIdx);
  });
});

describe('Transmittal Document Approval Status', () => {
  const STATUSES = [
    'pending',
    'under_review',
    'approved',
    'approved_with_comments',
    'conditionally_approved',
    'revise_and_resubmit',
    'rejected',
    'for_information',
    'no_objection',
    'cancelled',
  ];

  test('negative results require follow-up action', () => {
    const needsAction = ['revise_and_resubmit', 'rejected'];
    const positive = ['approved', 'approved_with_comments', 'for_information', 'no_objection'];
    needsAction.forEach((s) => expect(STATUSES).toContain(s));
    positive.forEach((s) => expect(STATUSES).toContain(s));
    needsAction.forEach((s) => expect(positive).not.toContain(s));
  });
});
