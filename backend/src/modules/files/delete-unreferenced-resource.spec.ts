import { describe, expect, it } from '@jest/globals';
import { deleteUnreferencedResource } from './delete-unreferenced-resource';

describe('reference-safe resource deletion', () => {
  it('preserves the blob when a database reference rejects deletion', async () => {
    const objects = new Set(['blob']);
    const removeBlob = async () => { objects.delete('blob'); };
    expect(await deleteUnreferencedResource(async () => {
      throw { driverError: { code: '23503' } };
    }, removeBlob)).toBe(false);
    expect(objects.has('blob')).toBe(true);
  });

  it('does not delete storage when a concurrent request already removed the row', async () => {
    const objects = new Set(['blob']);
    const removeBlob = async () => { objects.delete('blob'); };
    expect(await deleteUnreferencedResource(async () => false, removeBlob)).toBe(false);
    expect(objects.has('blob')).toBe(true);
  });

  it('deletes storage only after successful database deletion', async () => {
    const steps: string[] = [];
    expect(await deleteUnreferencedResource(async () => {
      steps.push('database');
      return true;
    }, async () => { steps.push('storage'); })).toBe(true);
    expect(steps).toEqual(['database', 'storage']);
  });

  it('surfaces unexpected database errors without touching storage', async () => {
    const objects = new Set(['blob']);
    const removeBlob = async () => { objects.delete('blob'); };
    await expect(deleteUnreferencedResource(async () => {
      throw new Error('database unavailable');
    }, removeBlob)).rejects.toThrow('database unavailable');
    expect(objects.has('blob')).toBe(true);
  });
});
