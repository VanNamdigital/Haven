const baseUrl = process.env.DMS_API_URL ?? 'http://localhost:3000';

async function main() {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}/health/ready`);
  if (!response.ok) {
    throw new Error(`Readiness endpoint returned ${response.status}`);
  }
  const envelope = await response.json();
  const payload = envelope?.data ?? envelope;
  if (payload?.status !== 'ready') {
    throw new Error(`Unexpected readiness status: ${payload?.status}`);
  }
  console.log(JSON.stringify({ status: payload.status }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
