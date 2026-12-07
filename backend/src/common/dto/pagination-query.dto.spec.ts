import 'reflect-metadata';
import { describe, expect, it } from '@jest/globals';
import { resolvePagination } from './pagination-query.dto';

describe('resolvePagination', () => {
  it('uses stable defaults when no page controls are supplied', () => {
    expect(resolvePagination({})).toEqual({ page: 1, limit: 100, skip: 0 });
  });

  it('clamps unsafe values to the supported range', () => {
    expect(resolvePagination({ page: -3, limit: 10_000 })).toEqual({ page: 1, limit: 500, skip: 0 });
  });

  it('calculates offset from page and limit', () => {
    expect(resolvePagination({ page: 4, limit: 25 })).toEqual({ page: 4, limit: 25, skip: 75 });
  });
});
