import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
// Test the installed artifact, including its packaged dependencies.
const braces = require('braces');
assert.equal(require('braces/package.json').name, '@haven/braces-safe');
assert.deepEqual(braces.expand('src/{api,worker}/file-{1..3}.ts'), [
  'src/api/file-1.ts','src/api/file-2.ts','src/api/file-3.ts',
  'src/worker/file-1.ts','src/worker/file-2.ts','src/worker/file-3.ts',
]);
assert.equal(braces.compile('src/{api,worker}/file.ts'), 'src/(api|worker)/file.ts');
assert.equal(braces.stringify(braces.parse('a/{b,c}/d')), 'a/{b,c}/d');
assert.throws(() => braces.compile('{'.repeat(5000) + 'a,b' + '}'.repeat(5000)), /nesting/);
assert.throws(() => braces.expand('{1..1000000}', { rangeLimit: false }), /range limit/);
assert.throws(() => braces.expand('{a,b}'.repeat(20)), /safety limit/);
let ast = { type: 'text', value: 'a' };
for (let index=0; index<2000; index++) ast={type:'brace',nodes:[ast]};
for (const helper of ['compile','expand','stringify']) assert.throws(() => braces[helper](ast), /safety limit/);
const cycle = { type: 'root', nodes: [] }; cycle.nodes.push(cycle);
assert.throws(() => braces.compile(cycle), /Cyclic/);
// Exercise a consumer's installed override as well as the fork directly.
const child = spawnSync(process.execPath, ['-e', "const m=require('micromatch'); if(!m.isMatch('src/a.ts','src/*.{ts,tsx}')) process.exit(1); try{m.braces('{'.repeat(5000)+'a,b'+'}'.repeat(5000));process.exit(2)}catch(e){if(!/safety limit/.test(e.message)) process.exit(3)}"], { timeout: 5000, encoding: 'utf8' });
assert.equal(child.status, 0, child.stderr);
console.log('Bounded braces compatibility/depth/cycle/expansion and installed-consumer checks passed.');
