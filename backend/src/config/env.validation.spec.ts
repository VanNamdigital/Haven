import { describe, expect, it } from '@jest/globals';
import { envValidationSchema } from './env.validation';

const productionEnv = {
  APP_NAME: 'DMS Cloud Workspace',
  NODE_ENV: 'production',
  PORT: 3000,
  CORS_ORIGINS: 'https://app.example.com',
  DATABASE_URL: 'postgresql://dms:strong-db-password@postgres:5432/dms',
  REDIS_URL: 'redis://:strong-redis-password@redis:6379',
  REDIS_PASSWORD: 'strong-redis-password',
  MINIO_ENDPOINT: 'minio:9000',
  MINIO_REGION: 'us-east-1',
  MINIO_ACCESS_KEY: 'dmsminio',
  MINIO_SECRET_KEY: 'strong-minio-secret',
  MINIO_USE_SSL: false,
  MINIO_BUCKET_FILES: 'dms-files',
  MINIO_BUCKET_TEMP: 'dms-temp',
  MINIO_BUCKET_PROCESSED: 'dms-processed',
  MINIO_BUCKET_QUARANTINE: 'dms-quarantine',
  CLAMAV_HOST: 'clamav',
  CLAMAV_PORT: 3310,
  CLAMAV_REQUIRED: true,
  CLAMAV_TIMEOUT_MS: 30000,
  KEYCLOAK_ISSUER: 'http://keycloak:8080/realms/dms',
  KEYCLOAK_AUDIENCE: 'dms-api',
  KEYCLOAK_JWKS_URI: 'http://keycloak:8080/realms/dms/protocol/openid-connect/certs',
  KEYCLOAK_CLIENT_ID: 'dms-api',
  KEYCLOAK_REALM: 'dms',
  KEYCLOAK_BASE_URL: 'http://keycloak:8080',
  KEYCLOAK_ADMIN_USERNAME: 'kcadmin',
  KEYCLOAK_ADMIN_PASSWORD: 'strong-keycloak-password',
  EMAIL_WEBHOOK_URL: '',
  EMAIL_FROM: 'DMS Cloud Workspace <no-reply@dms.local>',
  SMTP_HOST: 'mailhog',
  SMTP_PORT: 1025,
  SMTP_SECURE: false,
  SMTP_USER: '',
  SMTP_PASSWORD: '',
  COLLABORA_PUBLIC_URL: 'http://collabora:9980',
  COLLABORA_PASSWORD: 'strong-collabora-password',
  COLLABORA_BROWSER_PATH: '/browser/local/cool.html',
  WOPI_BASE_URL: 'http://api:3000',
  API_PUBLIC_URL: 'http://api:3000',
  MAX_FILE_SIZE: 5368709120,
  CHUNK_SIZE: 104857600,
  PRESIGNED_URL_EXPIRY: 900,
  STORAGE_QUOTA_DEFAULT: 5368709120,
  SESSION_TIMEOUT: 28800,
  FILE_LOCK_TIMEOUT_HOURS: 4,
  ROUTE_TOKEN_SECRET: 'local-route-token-secret-with-32-chars',
};

function validate(values: Record<string, unknown>): void {
  const result = envValidationSchema.validate(values, { abortEarly: false });
  if (result.error) {
    throw result.error;
  }
}

describe('production environment validation', () => {
  it('accepts an optional public web origin and keeps API origin compatibility', () => {
    expect(() => validate(productionEnv)).not.toThrow();
    expect(() => validate({ ...productionEnv, WEB_PUBLIC_URL: 'https://share.example.test' })).not.toThrow();
    expect(() => validate({ ...productionEnv, WEB_PUBLIC_URL: '' })).not.toThrow();
  });

  it('accepts one configured SMTP provider', () => {
    expect(() => validate(productionEnv)).not.toThrow();
  });


  it('rejects wildcard and null CORS origins with credentials', () => {
    expect(() => validate({ ...productionEnv, CORS_ORIGINS: '*' })).toThrow(/wildcard or null/);
    expect(() => validate({ ...productionEnv, CORS_ORIGINS: 'null' })).toThrow(/wildcard or null/);
  });

  it('rejects non-HTTPS CORS origins in production', () => {
    expect(() => validate({ ...productionEnv, CORS_ORIGINS: 'http://app.example.com' })).toThrow(/HTTPS/);
  });

  it('rejects blank CORS origin entries', () => {
    expect(() => validate({ ...productionEnv, CORS_ORIGINS: 'https://app.example.com,' })).toThrow(/explicit origins/);
  });
  it('rejects production startup without an email provider', () => {
    expect(() => validate({ ...productionEnv, SMTP_HOST: '' })).toThrow(/exactly one provider/);
  });

  it('rejects production startup with competing email providers', () => {
    expect(() =>
      validate({
        ...productionEnv,
        EMAIL_WEBHOOK_URL: 'https://hooks.internal.local/email',
      }),
    ).toThrow(/exactly one provider/);
  });
});

