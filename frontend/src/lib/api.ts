import axios from 'axios';

const runtimeConfig = (window as Window & { __DMS_CONFIG__?: Record<string, string> }).__DMS_CONFIG__ ?? {};
const debugApi = import.meta.env.DEV || runtimeConfig.DEBUG_API_LOGS === 'true';

function safeDebugUrl(baseURL: string | undefined, url: string | undefined): string {
  return `${baseURL ?? ''}${url ?? ''}`.replace(/(\/public\/)[^/?]+/g, '$1[redacted]');
}

function getApiBaseUrl(): string {
  return runtimeConfig.API_BASE_URL ?? 'http://localhost:3000';
}

export const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: Number(runtimeConfig.API_TIMEOUT_MS ?? 30000),
  withCredentials: false,
});

api.interceptors.request.use((config) => {
  (config as { __startTs?: number }).__startTs = Date.now();
  if (debugApi) {
    console.debug('[API][request]', {
      method: config.method?.toUpperCase(),
      url: safeDebugUrl(config.baseURL, config.url),
      params: config.params ?? null,
      hasBody: config.data !== undefined,
    });
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (debugApi) {
      const config = response.config as { __startTs?: number; method?: string; baseURL?: string; url?: string };
      const elapsedMs = typeof config.__startTs === 'number' ? Date.now() - config.__startTs : undefined;
      console.debug('[API][response]', {
        method: config.method?.toUpperCase(),
        url: safeDebugUrl(config.baseURL, config.url),
        status: response.status,
        elapsedMs,
      });
    }
    if (response.data && typeof response.data === 'object' && 'requestId' in response.data && 'data' in response.data) {
      response.data = response.data.data;
    }
    return response;
  },
  async (error) => {
    if (debugApi) {
      const config = (error?.config ?? {}) as { __startTs?: number; method?: string; baseURL?: string; url?: string };
      const elapsedMs = typeof config.__startTs === 'number' ? Date.now() - config.__startTs : undefined;
      console.debug('[API][error]', {
        method: config.method?.toUpperCase(),
        url: safeDebugUrl(config.baseURL, config.url),
        status: error?.response?.status,
        elapsedMs,
      });
    }
    if (error?.response?.data) {
      const payload = error.response.data;
      // Download endpoints return a Blob even when the server sends a JSON error.
      if (payload instanceof Blob && payload.size <= 64 * 1024 && payload.type.includes('json')) {
        try { error.response.data = JSON.parse(await payload.text()); } catch { /* preserve the HTTP error */ }
      }
      const detail = error.response.data.detail ?? error.response.data.message ?? 'Unknown error';
      const errorCode = error.response.data.errorCode;
      if (errorCode === 'WATERMARK_PENDING' && error.config?.method?.toLowerCase() === 'get') {
        const config = error.config as typeof error.config & { __watermarkRetries?: number };
        if ((config.__watermarkRetries ?? 0) < 15 && !config.signal?.aborted) {
          config.__watermarkRetries = (config.__watermarkRetries ?? 0) + 1;
          await new Promise(resolve => window.setTimeout(resolve, 2000));
          if (!config.signal?.aborted) return api.request(config);
        }
      }
      if (detail && typeof detail === 'string') {
        error.message = detail;
        return Promise.reject(error);
      }
      if (errorCode && typeof errorCode === 'string') {
        error.message = errorCode;
        return Promise.reject(error);
      }
    }
    return Promise.reject(error);
  },
);
