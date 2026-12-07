import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Contract for `backend/scripts/arch-guard.ts` (Appendix B).
 * Drive Core must never reference industry standards or Platform presets/rules.
 */
const CORE_DIRS = ['files', 'workspaces', 'folders', 'shares'].map((dir) =>
  join(__dirname, '..', '..', dir),
);

const FORBIDDEN_PATTERNS = [
  /iso[_-]?19650/i,
  /qd[_-]?258/i,
  /from\s+['"].*platform\/presets/,
  /from\s+['"].*platform\/rules/,
  /from\s+['"].*platform\/workflow-runtime/,
  /WIP.*Shared.*Published.*Archived/,
  /wip.*shared.*published.*archived/,
];

function walk(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) results.push(...walk(full));
    else if (full.endsWith('.ts') && !full.endsWith('.spec.ts')) results.push(full);
  }
  return results;
}

describe('arch-guard', () => {
  it('Drive Core is standard-agnostic', () => {
    const failures: string[] = [];
    for (const coreDir of CORE_DIRS) {
      for (const file of walk(coreDir)) {
        const content = readFileSync(file, 'utf-8');
        for (const pattern of FORBIDDEN_PATTERNS) {
          if (pattern.test(content)) {
            failures.push(`${file} matches ${pattern}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
