import * as Joi from 'joi';

const PLACEHOLDER_VALUES = new Set([
  '',
  'change_me',
  'admin',
  'admin123',
  'minioadmin',
  'minioadmin123',
  'password',
]);

function assertProductionValue(values: Record<string, unknown>, key: string): void {
  const raw = values[key];
  const value = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim();
  const lowerValue = value.toLowerCase();
  if (
    PLACEHOLDER_VALUES.has(lowerValue) ||
    lowerValue.includes('change_me') ||
    lowerValue.includes('example.com') ||
    /^<[^>]+>$/.test(value)
  ) {
    throw new Error(`${key} must be set to a non-placeholder value when NODE_ENV=production.`);
  }
}

function validateCorsOrigins(values: Record<string, unknown>): void {
  const raw = String(values.CORS_ORIGINS ?? '');
  const origins = raw.split(',').map((origin) => origin.trim());
  if (origins.length === 0 || origins.some((origin) => !origin)) {
    throw new Error('CORS_ORIGINS must be a comma-separated list of explicit origins.');
  }
  for (const origin of origins) {
    const lowerOrigin = origin.toLowerCase();
    if (lowerOrigin === '*' || lowerOrigin === 'null') {
      throw new Error('CORS_ORIGINS cannot include wildcard or null origins when credentials are enabled.');
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS contains an invalid origin: ${origin}`);
    }
    if (
      values.NODE_ENV === 'production' &&
      parsed.protocol !== 'https:' &&
      parsed.hostname !== 'localhost' &&
      parsed.hostname !== '127.0.0.1'
    ) {
      throw new Error('CORS_ORIGINS must use HTTPS origins in production.');
    }
  }
}

function validateProductionRuntimeConfig(values: Record<string, unknown>): Record<string, unknown> {
  validateCorsOrigins(values);
  if (values.NODE_ENV !== 'production') {
    return values;
  }

  [
    'DATABASE_URL',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'KEYCLOAK_CLIENT_ID',
    'COLLABORA_PASSWORD',
    'ROUTE_TOKEN_SECRET',
  ].forEach((key) => assertProductionValue(values, key));

  const emailWebhookUrl = String(values.EMAIL_WEBHOOK_URL ?? '').trim();
  const smtpHost = String(values.SMTP_HOST ?? '').trim();
  if ((emailWebhookUrl && smtpHost) || (!emailWebhookUrl && !smtpHost)) {
    throw new Error(
      'Production email delivery requires exactly one provider: EMAIL_WEBHOOK_URL or SMTP_HOST.',
    );
  }
  if (emailWebhookUrl) {
    assertProductionValue(values, 'EMAIL_WEBHOOK_URL');
    for (const key of ['EMAIL_WEBHOOK_URL','EMAIL_WEBHOOK_HEALTH_URL']) {
      const value = String(values[key] ?? '');
      if (value && new URL(value).protocol !== 'https:') throw new Error(`${key} must use HTTPS in production.`);
    }
  }
  if (smtpHost) {
    assertProductionValue(values, 'SMTP_HOST');
    const smtpUser = String(values.SMTP_USER ?? '').trim();
    const smtpPassword = String(values.SMTP_PASSWORD ?? '').trim();
    if ((smtpUser && !smtpPassword) || (!smtpUser && smtpPassword)) {
      throw new Error(
        'SMTP_USER and SMTP_PASSWORD must be set together when SMTP authentication is used.',
      );
    }
    if (smtpUser) {
      assertProductionValue(values, 'SMTP_USER');
      assertProductionValue(values, 'SMTP_PASSWORD');
    }
  }

  if (values.REDIS_URL && typeof values.REDIS_URL === 'string' && !values.REDIS_URL.includes('@')) {
    throw new Error('REDIS_URL must include a password in production. Set REDIS_PASSWORD.');
  }

  const adminClientSecret = String(values.KEYCLOAK_ADMIN_CLIENT_SECRET ?? '').trim();
  if (adminClientSecret && !PLACEHOLDER_VALUES.has(adminClientSecret.toLowerCase())) {
    return values;
  }
  assertProductionValue(values, 'KEYCLOAK_ADMIN_PASSWORD');

  return values;
}

export const envValidationSchema = Joi.object({
  KEYCLOAK_INTROSPECTION_CLIENT_ID: Joi.string().allow('').default(''),
  KEYCLOAK_INTROSPECTION_CLIENT_SECRET: Joi.string().allow('').default(''),
  REDIS_SENTINELS: Joi.string().allow('').default(''),
  REDIS_SENTINEL_MASTER: Joi.string().allow('').default(''),
  REDIS_SENTINEL_PASSWORD: Joi.string().allow('').default(''),
  REDIS_SENTINEL_TLS: Joi.boolean().empty('').default(false),
  REDIS_TLS_CA_FILE: Joi.string().allow('').default(''),
  DATABASE_CA_FILE: Joi.string().allow('').default(''),
  GOVERNANCE_RECONCILIATION_WRITES_QUIESCED: Joi.boolean().empty('').default(false),
  APP_NAME: Joi.string().required(),
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),
  PORT: Joi.number().integer().positive().required(),
  CORS_ORIGINS: Joi.string().required(),
  RATE_LIMIT_TTL_MS: Joi.number().integer().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: Joi.number().integer().positive().default(100),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),
  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis'] })
    .required(),
  REDIS_PASSWORD: Joi.string().allow('').default(''),
  MINIO_ENDPOINT: Joi.string().required(),
  MINIO_REGION: Joi.string().required(),
  MINIO_ACCESS_KEY: Joi.string().required(),
  MINIO_SECRET_KEY: Joi.string().required(),
  MINIO_USE_SSL: Joi.boolean().required(),
  MINIO_BUCKET_FILES: Joi.string().required(),
  MINIO_BUCKET_TEMP: Joi.string().default('dms-temp'),
  MINIO_BUCKET_PROCESSED: Joi.string().required(),
  MINIO_BUCKET_QUARANTINE: Joi.string().required(),
  MINIO_SERVER_SIDE_ENCRYPTION: Joi.string().valid('', 'AES256').default(''),
  MINIO_ENABLE_BUCKET_VERSIONING: Joi.boolean().default(true),
  MINIO_MANAGE_BUCKETS: Joi.boolean().empty('').when('NODE_ENV', { is: 'production', then: Joi.valid(false).default(false), otherwise: Joi.boolean().default(true) }),
  CLAMAV_HOST: Joi.string().required(),
  CLAMAV_PORT: Joi.number().integer().positive().required(),
  CLAMAV_REQUIRED: Joi.boolean().required(),
  CLAMAV_TIMEOUT_MS: Joi.number().integer().positive().required(),
  CLAMAV_LARGE_FILE_THRESHOLD_BYTES: Joi.number().integer().positive().default(209715200),
  CLAMAV_LARGE_TIMEOUT_MS: Joi.number().integer().positive().default(600000),
  CLAMAV_STREAM_CHUNK_SIZE_BYTES: Joi.number().integer().positive().max(16777216).default(1048576),
  JOB_WORKER_CONCURRENCY: Joi.number().integer().positive().default(1),
  ANTIVIRUS_LARGE_QUEUE_CONCURRENCY: Joi.number().integer().positive().default(1),
  ANTIVIRUS_NORMAL_QUEUE_CONCURRENCY: Joi.number().integer().positive().default(3),
  CLAMAV_MAX_RETRIES: Joi.number().integer().positive().default(3),
  CLAMAV_RETRY_DELAY_MS: Joi.number().integer().positive().default(60000),
  QUARANTINE_DELETE_DAYS: Joi.number().integer().positive().default(30),
  JOB_WORKER_REQUIRED: Joi.boolean().when('NODE_ENV', {
    is: 'production',
    then: Joi.boolean().default(true),
    otherwise: Joi.boolean().default(false),
  }),
  KEYCLOAK_ISSUER: Joi.string().uri().required(),
  KEYCLOAK_AUDIENCE: Joi.string().required(),
  KEYCLOAK_JWKS_URI: Joi.string().uri().required(),
  KEYCLOAK_CLIENT_ID: Joi.string().required(),
  KEYCLOAK_REALM: Joi.string().required(),
  KEYCLOAK_BASE_URL: Joi.string().uri().required(),
  KEYCLOAK_ADMIN_BASE_URL: Joi.string().uri().optional(),
  KEYCLOAK_ADMIN_REALM: Joi.string().default('master'),
  KEYCLOAK_ADMIN_CLIENT_ID: Joi.string().default('admin-cli'),
  KEYCLOAK_ADMIN_CLIENT_SECRET: Joi.string().allow('').default(''),
  KEYCLOAK_ADMIN_USERNAME: Joi.string().allow('').default(''),
  KEYCLOAK_ADMIN_PASSWORD: Joi.string().allow('').default(''),
  EMAIL_WEBHOOK_URL: Joi.string().allow('').uri().default(''),
  EMAIL_WEBHOOK_HEALTH_URL: Joi.string().uri({ scheme: ['https','http'] }).allow('').default(''),
  CLAMAV_SIGNATURE_TIMEZONE_OFFSET: Joi.string().pattern(/^[+-](?:0\d|1[0-4]):[0-5]\d$/).allow('').default(''),
  CLAMAV_MAX_SIGNATURE_AGE_HOURS: Joi.number().integer().positive().empty('').default(48),
  EMAIL_FROM: Joi.string().allow('').default('DMS Cloud Workspace <no-reply@dms.local>'),
  SMTP_HOST: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().allow('').default(''),
    otherwise: Joi.string().allow('').default(''),
  }),
  SMTP_PORT: Joi.number().integer().positive().default(25),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().allow('').default(''),
  SMTP_PASSWORD: Joi.string().allow('').default(''),
  COLLABORA_PASSWORD: Joi.string().required(),
  COLLABORA_PUBLIC_URL: Joi.string().uri().required(),
  COLLABORA_INTERNAL_URL: Joi.string().uri().optional(),
  COLLABORA_BROWSER_PATH: Joi.string()
    .pattern(/^\/browser\/[^/]+\/cool\.html$/)
    .required(),
  WOPI_BASE_URL: Joi.string().uri().required(),
  API_PUBLIC_URL: Joi.string().uri().required(),
  WEB_PUBLIC_URL: Joi.string().uri().allow('').optional(),
  JOB_WORKER_ENABLED: Joi.boolean().default(false),
  CAPABILITY_ROLLOUT_ENABLED: Joi.boolean().default(false),
  CAPABILITY_ROLLOUT_WORKSPACE_IDS: Joi.string().allow('').default(''),
  OCR_ENABLED: Joi.boolean().default(true),
  OCR_LANGUAGES: Joi.string().pattern(/^(eng|vie|rus|chi_sim|chi_tra)(\+(eng|vie|rus|chi_sim|chi_tra))*$/).default('eng+vie+rus+chi_sim+chi_tra'),
  ESIGN_ALLOW_MOCK: Joi.string().valid('true', 'false').default('false'),
  DOCUSIGN_BASE_URL: Joi.string().allow('').default(''),
  BACKUP_STATUS_FILE: Joi.string().allow('').default(''),
  DOCUSIGN_ACCOUNT_ID: Joi.string().allow('').default(''),
  DOCUSIGN_ACCESS_TOKEN: Joi.string().allow('').default(''),
  DOCUSIGN_CALLBACK_URL: Joi.string().allow('').default(''),
  DOCUSIGN_CONNECT_HMAC_SECRET: Joi.string().allow('').default(''),
  OCR_MAX_PDF_PAGES: Joi.number().integer().positive().default(3),
  OCR_TIMEOUT_MS: Joi.number().integer().positive().default(120000),
  OCR_PDF_RENDER_TIMEOUT_MS: Joi.number().integer().positive().default(120000),
  IFC_CONVERSION_MAX_INDICES_FOR_EDGE: Joi.number().integer().min(0).default(0),
  IFC_CONVERSION_MIN_TILE_SIZE: Joi.number().integer().positive().default(1000),
  IFC_CONVERSION_DISABLE_GEOMETRY_REUSE: Joi.boolean().default(false),
  IFC_CONVERSION_INCLUDE_TYPES: Joi.string().allow('').default(''),
  IFC_CONVERSION_EXCLUDE_TYPES: Joi.string()
    .allow('')
    .default('IFCSPACE,IFCOPENINGELEMENT,IFCANNOTATION,IFCGRID,IFCGRIDAXIS'),
  IFC_CONVERSION_TIMEOUT_MS: Joi.number().integer().positive().default(600000),
  MAX_FILE_SIZE: Joi.number().integer().positive().required(),
  CHUNK_SIZE: Joi.number().integer().positive().required(),
  PRESIGNED_URL_EXPIRY: Joi.number().integer().positive().required(),
  STORAGE_QUOTA_DEFAULT: Joi.number().integer().positive().required(),
  SESSION_TIMEOUT: Joi.number().integer().positive().required(),
  FILE_LOCK_TIMEOUT_HOURS: Joi.number().integer().positive().required(),
  ROUTE_TOKEN_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(32).required(),
    otherwise: Joi.string().allow('').default(''),
  }),
}).custom(validateProductionRuntimeConfig, 'production placeholder secret validation');

