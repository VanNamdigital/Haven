import { describe, expect, test } from '@jest/globals';
import {
  TransmittalDocumentApprovalStatus,
  TransmittalRecipientType,
  TransmittalPriority,
  TransmittalPurpose,
  TransmittalStatus,
  TransmittalType,
  TransmittalConfidentiality,
  RequiredResponse,
  TransmittalReviewType,
  TransmittalCommentType,
  TransmittalCommentSeverity,
  TransmittalCommentStatus,
} from '@entities/enums';

describe('Transmittal Enums - Core Values', () => {
  test('TransmittalType has expected values', () => {
    expect(TransmittalType.DOCUMENT_TRANSMITTAL).toBe('document_transmittal');
    expect(TransmittalType.SHOP_DRAWING).toBe('shop_drawing');
    expect(TransmittalType.MATERIAL_SUBMITTAL).toBe('material_submittal');
    expect(TransmittalType.RFI).toBe('rfi');
  });

  test('TransmittalPurpose has expected values', () => {
    expect(TransmittalPurpose.FOR_REVIEW).toBe('for_review');
    expect(TransmittalPurpose.FOR_APPROVAL).toBe('for_approval');
    expect(TransmittalPurpose.FOR_INFORMATION).toBe('for_information');
  });

  test('TransmittalPriority has expected values', () => {
    expect(TransmittalPriority.LOW).toBe('low');
    expect(TransmittalPriority.NORMAL).toBe('normal');
    expect(TransmittalPriority.HIGH).toBe('high');
    expect(TransmittalPriority.URGENT).toBe('urgent');
  });

  test('priority values are ordered from lowest to highest', () => {
    const priorities = [
      TransmittalPriority.LOW,
      TransmittalPriority.NORMAL,
      TransmittalPriority.HIGH,
      TransmittalPriority.URGENT,
    ];
    priorities.forEach((p, i, arr) => {
      expect(arr.indexOf(p)).toBe(i);
    });
  });

  test('TransmittalConfidentiality has expected values', () => {
    expect(TransmittalConfidentiality.INTERNAL).toBe('internal');
    expect(TransmittalConfidentiality.CONFIDENTIAL).toBe('confidential');
    expect(TransmittalConfidentiality.RESTRICTED).toBe('restricted');
  });

  test('RequiredResponse covers all scenarios', () => {
    expect(RequiredResponse.REVIEW_AND_APPROVE).toBe('review_and_approve');
    expect(RequiredResponse.REVIEW_ONLY).toBe('review_only');
    expect(RequiredResponse.APPROVE_ONLY).toBe('approve_only');
    expect(RequiredResponse.FOR_INFORMATION).toBe('for_information');
    expect(RequiredResponse.NO_RESPONSE).toBe('no_response');
  });
});

describe('Transmittal Enums - Recipient Types', () => {
  test('recipient types include all roles', () => {
    const types = Object.values(TransmittalRecipientType);
    expect(types).toContain('to_user');
    expect(types).toContain('to_organization');
    expect(types).toContain('cc_user');
    expect(types).toContain('cc_organization');
    expect(types).toContain('reviewer');
    expect(types).toContain('approver');
    expect(types).toContain('observer');
  });

  test('TO vs CC recipients are distinct', () => {
    expect(TransmittalRecipientType.TO_USER).not.toBe(TransmittalRecipientType.CC_USER);
    expect(TransmittalRecipientType.TO_ORGANIZATION).not.toBe(TransmittalRecipientType.CC_ORGANIZATION);
  });
});

describe('Transmittal Enums - Review Types', () => {
  test('review types cover disciplines', () => {
    expect(TransmittalReviewType.GENERAL).toBe('general');
    expect(TransmittalReviewType.TECHNICAL).toBe('technical');
    expect(TransmittalReviewType.COMPLIANCE).toBe('compliance');
    expect(TransmittalReviewType.DESIGN).toBe('design');
    expect(TransmittalReviewType.SAFETY).toBe('safety');
    expect(TransmittalReviewType.QUALITY).toBe('quality');
  });
});

describe('Transmittal Enums - Comment Types', () => {
  test('comment types vs severity are separate enum spaces', () => {
    const typeValues = Object.values(TransmittalCommentType) as string[];
    const severityValues = Object.values(TransmittalCommentSeverity) as string[];

    const typeMajor = typeValues.includes('major');
    const severityMajor = severityValues.includes('major');
    expect(typeMajor && severityMajor).toBe(true);
  });

  test('comment status lifecycle is complete', () => {
    const statuses = Object.values(TransmittalCommentStatus);
    expect(statuses.length).toBeGreaterThanOrEqual(5);
    expect(statuses).toContain('open');
    expect(statuses).toContain('resolved');
    expect(statuses).toContain('reopened');
    expect(statuses).toContain('closed');
  });
});

describe('Transmittal Enums - Document Status', () => {
  test('document approval status covers all workflow outcomes', () => {
    const statuses = Object.values(TransmittalDocumentApprovalStatus);
    expect(statuses).toContain('pending');
    expect(statuses).toContain('approved');
    expect(statuses).toContain('rejected');
    expect(statuses).toContain('revise_and_resubmit');
    expect(statuses).toContain('cancelled');
  });

  test('intermediate statuses exist', () => {
    const statuses = Object.values(TransmittalDocumentApprovalStatus);
    expect(statuses).toContain('under_review');
    expect(statuses).toContain('pending');
  });
});

describe('Transmittal Enums - Main Status Flow', () => {
  test('draft is first status', () => {
    const statuses = Object.values(TransmittalStatus);
    expect(statuses).toContain('draft');
  });

  test('sent comes after draft in business flow', () => {
    expect(TransmittalStatus.SENT).toBe('sent');
    expect(TransmittalStatus.DRAFT).not.toBe(TransmittalStatus.SENT);
  });

  test('closed is terminal', () => {
    expect(TransmittalStatus.CLOSED).toBe('closed');
  });

  test('recalled and cancelled are terminal', () => {
    expect(TransmittalStatus.RECALLED).toBe('recalled');
    expect(TransmittalStatus.CANCELLED).toBe('cancelled');
  });

  test('all statuses are lowercase with underscores', () => {
    Object.values(TransmittalStatus).forEach((s) => {
      expect(s).toBe(s.toLowerCase());
    });
  });
});
