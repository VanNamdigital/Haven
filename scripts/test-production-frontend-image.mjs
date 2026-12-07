import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [image, evidencePath] = process.argv.slice(2);
assert.ok(image, 'An explicitly selected test image is required');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const container = docker('run', '-d', '--rm', '-p', '127.0.0.1::80', '-e', 'API_BASE_URL=https://api.example.test', image);
try {
  const port = docker('port', container, '80/tcp').split(':').at(-1);
  const base = `http://127.0.0.1:${port}`;
  let response;
  for (let attempt = 0; ; attempt++) {
    try { response = await fetch(base); if (response.status === 200) break; } catch { /* Wait only for our disposable container. */ }
    assert.ok(attempt < 60, 'Frontend image did not become ready');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const html = await response.text();
  const asset = html.match(/src="(\/assets\/[^" ]+\.js)"/)?.[1];
  assert.ok(asset, 'Built entrypoint asset missing');
  const config = await fetch(`${base}/config.js`);
  assert.equal(config.status, 200);
  assert.match(await config.text(), /https:\/\/api\.example\.test/);
  assert.match(config.headers.get('cache-control'), /no-store/);
  const bundle = await fetch(`${base}${asset}`);
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get('cache-control'), /immutable/);
  assert.ok((await bundle.text()).length > 100);
  const deepLink = await fetch(`${base}/folders/image-smoke`);
  assert.equal(deepLink.status, 200);
  assert.equal(await deepLink.text(), html);
  docker('exec', container, 'nginx', '-t');
  const result = { image, checkedAt: new Date().toISOString(), checks: ['entrypoint runtime config', 'uncached config.js', 'immutable bundled asset', 'SPA fallback', 'actual nginx configuration'], productionModified: false };
  if (evidencePath) writeFileSync(evidencePath, JSON.stringify(result, null, 2));
  console.log('Frontend image HTTP smoke passed: runtime config, asset cache, SPA fallback and nginx configuration.');
} finally { docker('stop', container); }
