const baseUrl = (process.env.DMS_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const iterations = Number(process.env.DMS_LOAD_ITERATIONS ?? 60);
const concurrency = Number(process.env.DMS_LOAD_CONCURRENCY ?? 6);
const maxP95Ms = Number(process.env.DMS_LOAD_MAX_P95_MS ?? 750);
const paths = ['/health/live', '/health/ready', '/auth/oidc-configuration'];

async function timedFetch(path) {
  const started = performance.now();
  const response = await fetch(`${baseUrl}${path}`);
  const elapsed = performance.now() - started;
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  await response.arrayBuffer();
  return elapsed;
}

async function worker(results) {
  while (results.length < iterations) {
    const index = results.length;
    results.push(-1);
    const path = paths[index % paths.length];
    results[index] = await timedFetch(path);
  }
}

async function main() {
  const results = [];
  await Promise.all(Array.from({ length: concurrency }, () => worker(results)));
  const sorted = results.slice().sort((a, b) => a - b);
  const p95 = sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)];
  const avg = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  if (p95 > maxP95Ms) {
    throw new Error(`Load smoke p95 ${Math.round(p95)}ms exceeded ${maxP95Ms}ms`);
  }
  console.log(JSON.stringify({ ok: true, iterations, concurrency, avgMs: Math.round(avg), p95Ms: Math.round(p95) }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
