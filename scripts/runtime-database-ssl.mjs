import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Reuse the runtime CA validation for operator reports against the HA database.
// The backend build is needed only when an explicit CA file is configured.
export function runtimeDatabaseSsl(url) {
  if (!process.env.DATABASE_CA_FILE) return undefined;
  return require('../backend/dist/common/database-ssl.js').databaseSsl(url);
}
