import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const CORE_DIRS = ['src/modules/files', 'src/modules/workspaces', 'src/modules/folders', 'src/modules/shares'];
const FORBIDDEN_PATTERNS = [
  /iso[_-]?19650/i,
  /qd[_-]?258/i,
  /from\s+['"].*platform\/presets/,
  /from\s+['"].*platform\/rules/,
  /from\s+['"].*platform\/workflow-runtime/,
  /WIP.*Shared.*Published.*Archived/,
  /wip.*shared.*published.*archived/,
];

let failures = 0;

function walk(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) results.push(...walk(full));
    else if (full.endsWith('.ts') && !full.endsWith('.spec.ts')) results.push(full);
  }
  return results;
}

for (const coreDir of CORE_DIRS) {
  for (const file of walk(coreDir)) {
    const content = readFileSync(file, 'utf-8');
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(content)) {
        console.error(`✗ ARCH-GUARD VIOLATION: ${file} matches ${pattern}`);
        failures++;
      }
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} architecture violation(s). Drive Core must remain standard-agnostic.`);
  process.exit(1);
}
console.log('✓ Architecture guard passed — Drive Core is standard-agnostic.');
