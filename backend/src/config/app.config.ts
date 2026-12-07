import { registerAs } from '@nestjs/config';

export interface AppConfig {
  appName: string;
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  corsOrigins: string[];
  rateLimitTtlMs: number;
  rateLimitMaxRequests: number;
  keycloakIssuer: string;
  keycloakAudience: string;
  keycloakJwksUri: string;
  keycloakClientId: string;
  keycloakRealm: string;
  keycloakBaseUrl: string;
  keycloakAdminBaseUrl: string;
  keycloakAdminRealm: string;
  keycloakAdminClientId: string;
  keycloakAdminClientSecret: string;
  keycloakAdminUsername: string;
  keycloakAdminPassword: string;
  emailWebhookUrl: string;
  emailFrom: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  databaseUrl: string;
  redisUrl: string;
  minioEndpoint: string;
  minioRegion: string;
  minioAccessKey: string;
  minioSecretKey: string;
  minioUseSsl: boolean;
  minioBucketFiles: string;
  minioBucketTemp: string;
  minioBucketProcessed: string;
  minioBucketQuarantine: string;
  minioServerSideEncryption: string;
  minioEnableBucketVersioning: boolean;
  clamavHost: string;
  clamavPort: number;
  clamavRequired: boolean;
  clamavTimeoutMs: number;
  clamavLargeFileThresholdBytes: number;
  clamavLargeTimeoutMs: number;
  clamavStreamChunkSizeBytes: number;
  jobWorkerConcurrency: number;
  antivirusLargeQueueConcurrency: number;
  antivirusNormalQueueConcurrency: number;
  antivirusMaxRetries: number;
  antivirusRetryDelayMs: number;
  quarantineDeleteDays: number;
  jobWorkerRequired: boolean;
  maxFileSizeBytes: number;
  chunkSizeBytes: number;
  presignedUrlExpirySeconds: number;
  defaultStorageQuotaBytes: number;
  sessionTimeoutSeconds: number;
  lockTimeoutHours: number;
  collaboraPublicUrl: string;
  collaboraInternalUrl: string;
  collaboraBrowserPath: string;
  wopiBaseUrl: string;
  apiPublicUrl: string;
  webPublicUrl: string;
  jobWorkerEnabled: boolean;
  capabilityRolloutEnabled: boolean;
  capabilityRolloutWorkspaceIds: string;
  ocrEnabled: boolean;
  ocrLanguages: string;
  ocrMaxPdfPages: number;
  ocrTimeoutMs: number;
  ocrPdfRenderTimeoutMs: number;
  ifcConversionMaxIndicesForEdge: number;
  ifcConversionMinTileSize: number;
  ifcConversionDisableGeometryReuse: boolean;
  ifcConversionIncludeTypes: string;
  ifcConversionExcludeTypes: string;
  ifcConversionTimeoutMs: number;
  routeTokenSecret: string;
}

const readEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const readEnvOrDefault = (name: string, fallback: string): string => process.env[name] || fallback;

const readNumber = (name: string): number => Number.parseInt(readEnv(name), 10);

const readBoolean = (name: string): boolean => {
  const value = readEnv(name);
  return value === 'true';
};

export default registerAs(
  'app',
  (): AppConfig => ({
    appName: readEnv('APP_NAME'),
    nodeEnv: readEnv('NODE_ENV') as AppConfig['nodeEnv'],
    port: readNumber('PORT'),
    corsOrigins: readEnv('CORS_ORIGINS')
      .split(',')
      .map((x) => x.trim()),
    rateLimitTtlMs: Number.parseInt(readEnvOrDefault('RATE_LIMIT_TTL_MS', '60000'), 10),
    rateLimitMaxRequests: Number.parseInt(readEnvOrDefault('RATE_LIMIT_MAX_REQUESTS', '100'), 10),
    keycloakIssuer: readEnv('KEYCLOAK_ISSUER'),
    keycloakAudience: readEnv('KEYCLOAK_AUDIENCE'),
    keycloakJwksUri: readEnv('KEYCLOAK_JWKS_URI'),
    keycloakClientId: readEnv('KEYCLOAK_CLIENT_ID'),
    keycloakRealm: readEnv('KEYCLOAK_REALM'),
    keycloakBaseUrl: readEnv('KEYCLOAK_BASE_URL'),
    keycloakAdminBaseUrl: readEnvOrDefault('KEYCLOAK_ADMIN_BASE_URL', readEnv('KEYCLOAK_BASE_URL')),
    keycloakAdminRealm: readEnvOrDefault('KEYCLOAK_ADMIN_REALM', 'master'),
    keycloakAdminClientId: readEnvOrDefault('KEYCLOAK_ADMIN_CLIENT_ID', 'admin-cli'),
    keycloakAdminClientSecret: readEnvOrDefault('KEYCLOAK_ADMIN_CLIENT_SECRET', ''),
    keycloakAdminUsername: readEnvOrDefault('KEYCLOAK_ADMIN_USERNAME', ''),
    keycloakAdminPassword: readEnvOrDefault('KEYCLOAK_ADMIN_PASSWORD', ''),
    emailWebhookUrl: readEnvOrDefault('EMAIL_WEBHOOK_URL', ''),
    emailFrom: readEnvOrDefault('EMAIL_FROM', 'DMS Cloud Workspace <no-reply@dms.local>'),
    smtpHost: readEnvOrDefault('SMTP_HOST', ''),
    smtpPort: Number.parseInt(readEnvOrDefault('SMTP_PORT', '25'), 10),
    smtpSecure: readEnvOrDefault('SMTP_SECURE', 'false') === 'true',
    smtpUser: readEnvOrDefault('SMTP_USER', ''),
    smtpPassword: readEnvOrDefault('SMTP_PASSWORD', ''),
    databaseUrl: readEnv('DATABASE_URL'),
    redisUrl: readEnv('REDIS_URL'),
    minioEndpoint: readEnv('MINIO_ENDPOINT'),
    minioRegion: readEnv('MINIO_REGION'),
    minioAccessKey: readEnv('MINIO_ACCESS_KEY'),
    minioSecretKey: readEnv('MINIO_SECRET_KEY'),
    minioUseSsl: readBoolean('MINIO_USE_SSL'),
    minioBucketFiles: readEnv('MINIO_BUCKET_FILES'),
    minioBucketTemp: readEnvOrDefault('MINIO_BUCKET_TEMP', 'dms-temp'),
    minioBucketProcessed: readEnv('MINIO_BUCKET_PROCESSED'),
    minioBucketQuarantine: readEnv('MINIO_BUCKET_QUARANTINE'),
    minioServerSideEncryption: readEnvOrDefault('MINIO_SERVER_SIDE_ENCRYPTION', ''),
    minioEnableBucketVersioning:
      readEnvOrDefault('MINIO_ENABLE_BUCKET_VERSIONING', 'true') === 'true',
    clamavHost: readEnv('CLAMAV_HOST'),
    clamavPort: readNumber('CLAMAV_PORT'),
    clamavRequired: readBoolean('CLAMAV_REQUIRED'),
    clamavTimeoutMs: readNumber('CLAMAV_TIMEOUT_MS'),
    clamavLargeFileThresholdBytes: Number.parseInt(
      readEnvOrDefault('CLAMAV_LARGE_FILE_THRESHOLD_BYTES', String(200 * 1024 * 1024)),
      10,
    ),
    clamavLargeTimeoutMs: Number.parseInt(
      readEnvOrDefault('CLAMAV_LARGE_TIMEOUT_MS', '600000'),
      10,
    ),
    clamavStreamChunkSizeBytes: Number.parseInt(
      readEnvOrDefault('CLAMAV_STREAM_CHUNK_SIZE_BYTES', String(1024 * 1024)),
      10,
    ),
    jobWorkerConcurrency: Number.parseInt(readEnvOrDefault('JOB_WORKER_CONCURRENCY', '1'), 10),
    antivirusLargeQueueConcurrency: Number.parseInt(
      readEnvOrDefault('ANTIVIRUS_LARGE_QUEUE_CONCURRENCY', '1'),
      10,
    ),
    antivirusNormalQueueConcurrency: Number.parseInt(
      readEnvOrDefault('ANTIVIRUS_NORMAL_QUEUE_CONCURRENCY', '3'),
      10,
    ),
    antivirusMaxRetries: Number.parseInt(
      readEnvOrDefault('CLAMAV_MAX_RETRIES', '3'),
      10,
    ),
    antivirusRetryDelayMs: Number.parseInt(
      readEnvOrDefault('CLAMAV_RETRY_DELAY_MS', '60000'),
      10,
    ),
    quarantineDeleteDays: Number.parseInt(
      readEnvOrDefault('QUARANTINE_DELETE_DAYS', '30'),
      10,
    ),
    jobWorkerRequired:
      readEnvOrDefault(
        'JOB_WORKER_REQUIRED',
        readEnv('NODE_ENV') === 'production' ? 'true' : 'false',
      ) === 'true',
    maxFileSizeBytes: readNumber('MAX_FILE_SIZE'),
    chunkSizeBytes: readNumber('CHUNK_SIZE'),
    presignedUrlExpirySeconds: readNumber('PRESIGNED_URL_EXPIRY'),
    defaultStorageQuotaBytes: readNumber('STORAGE_QUOTA_DEFAULT'),
    sessionTimeoutSeconds: readNumber('SESSION_TIMEOUT'),
    lockTimeoutHours: readNumber('FILE_LOCK_TIMEOUT_HOURS'),
    collaboraPublicUrl: readEnv('COLLABORA_PUBLIC_URL'),
    collaboraInternalUrl: readEnvOrDefault(
      'COLLABORA_INTERNAL_URL',
      readEnv('COLLABORA_PUBLIC_URL'),
    ),
    collaboraBrowserPath: readEnv('COLLABORA_BROWSER_PATH'),
    wopiBaseUrl: readEnv('WOPI_BASE_URL'),
    apiPublicUrl: readEnv('API_PUBLIC_URL'),
    webPublicUrl: readEnvOrDefault('WEB_PUBLIC_URL', ''),
    jobWorkerEnabled: readEnvOrDefault('JOB_WORKER_ENABLED', 'false') === 'true',
    capabilityRolloutEnabled:
      readEnvOrDefault('CAPABILITY_ROLLOUT_ENABLED', 'false') === 'true',
    capabilityRolloutWorkspaceIds: readEnvOrDefault('CAPABILITY_ROLLOUT_WORKSPACE_IDS', ''),
    ocrEnabled: readEnvOrDefault('OCR_ENABLED', 'true') === 'true',
    ocrLanguages: readEnvOrDefault('OCR_LANGUAGES', 'eng+vie+rus+chi_sim+chi_tra'),
    ocrMaxPdfPages: Number.parseInt(readEnvOrDefault('OCR_MAX_PDF_PAGES', '3'), 10),
    ocrTimeoutMs: Number.parseInt(readEnvOrDefault('OCR_TIMEOUT_MS', '120000'), 10),
    ocrPdfRenderTimeoutMs: Number.parseInt(
      readEnvOrDefault('OCR_PDF_RENDER_TIMEOUT_MS', '120000'),
      10,
    ),
    ifcConversionMaxIndicesForEdge: Number.parseInt(
      readEnvOrDefault('IFC_CONVERSION_MAX_INDICES_FOR_EDGE', '0'),
      10,
    ),
    ifcConversionMinTileSize: Number.parseInt(
      readEnvOrDefault('IFC_CONVERSION_MIN_TILE_SIZE', '1000'),
      10,
    ),
    ifcConversionDisableGeometryReuse:
      readEnvOrDefault('IFC_CONVERSION_DISABLE_GEOMETRY_REUSE', 'false') === 'true',
    ifcConversionIncludeTypes: readEnvOrDefault('IFC_CONVERSION_INCLUDE_TYPES', ''),
    ifcConversionExcludeTypes: readEnvOrDefault(
      'IFC_CONVERSION_EXCLUDE_TYPES',
      'IFCSPACE,IFCOPENINGELEMENT,IFCANNOTATION,IFCGRID,IFCGRIDAXIS',
    ),
    ifcConversionTimeoutMs: Number.parseInt(
      readEnvOrDefault('IFC_CONVERSION_TIMEOUT_MS', '600000'),
      10,
    ),
    routeTokenSecret: readEnvOrDefault('ROUTE_TOKEN_SECRET', ''),
  }),
);
