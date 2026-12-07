import { readFileSync } from 'node:fs';
export function databaseSsl(url: string): { ca: string; rejectUnauthorized: true } | undefined {
  if (!process.env.DATABASE_CA_FILE) return undefined;
  const parsed = new URL(url);
  if (['sslmode','sslcert','sslkey','sslrootcert'].some(key => parsed.searchParams.has(key))) throw new Error('Configure DATABASE_CA_FILE without conflicting URL TLS parameters.');
  return { ca: readFileSync(process.env.DATABASE_CA_FILE, 'utf8'), rejectUnauthorized: true };
}
