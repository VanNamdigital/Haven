import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

function collectSpecFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) {
      return collectSpecFiles(fullPath);
    }
    return fullPath.endsWith('.spec.ts') ? [fullPath] : [];
  });
}

describe('backend test suite policy', () => {
  it('does not use mock-based unit specs in the default Jest suite', () => {
    const forbiddenFragments = [
      ['jest.', 'fn'],
      ['jest.', 'mock'],
      ['mockResolved', 'Value'],
      ['mockRejected', 'Value'],
      ['mock', 'Implementation', '('],
      ['mockReturn', 'Value'],
      ['createTesting', 'Module'],
      ['vi.', 'fn'],
      ['sin', 'on', '.'],
    ].map((parts) => parts.join(''));

    const findings = collectSpecFiles(join(__dirname, '..'))
      .map((filePath) => {
        const source = readFileSync(filePath, 'utf8');
        const matched = forbiddenFragments.filter((fragment) => source.includes(fragment));
        return { filePath, matched };
      })
      .filter(({ matched }) => matched.length > 0)
      .map(({ filePath, matched }) => `${relative(join(__dirname, '..'), filePath)}: ${matched.join(', ')}`);

    expect(findings).toEqual([]);
  });
});
