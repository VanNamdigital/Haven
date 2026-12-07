import dataSource from '../data-source';

async function run(): Promise<void> {
  await dataSource.initialize();
  const guard = dataSource.createQueryRunner();
  try {
    await guard.connect();
    const [lock] = await guard.query("SELECT pg_try_advisory_lock(hashtextextended('haven:forward-migrations',0)) AS acquired");
    if (!lock.acquired) throw new Error('Another migration process is active.');
    await dataSource.runMigrations();
  } finally {
    try { await guard.release(); } finally { await dataSource.destroy(); }
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
