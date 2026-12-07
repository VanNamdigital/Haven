const baseUrl = process.env.DMS_API_URL ?? 'http://localhost:3000';

async function expectOk(path) {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response;
}

async function main() {
  await expectOk('/health/live');
  await expectOk('/health/ready');
  await expectOk('/auth/oidc-configuration');
  console.log(JSON.stringify({ ok: true, checked: ['/health/live', '/health/ready', '/auth/oidc-configuration'] }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
