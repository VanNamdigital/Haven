import 'reflect-metadata';
import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { entities } from '@modules/database/entities.registry';
import { MIGRATIONS } from './migrations';
import { databaseSsl } from '@common/database-ssl';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to run database migrations.');
}

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  ssl: databaseSsl(databaseUrl),
  entities: entities as DataSourceOptions['entities'],
  migrations: MIGRATIONS,
  synchronize: false,
});
