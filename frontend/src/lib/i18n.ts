import type { SupportedLocale, TranslationKey, LocaleMetadata } from './i18n/types';
import { LOCALE_LABELS } from './i18n/types';
import { VI_VN } from './i18n/locales/vi-VN';
import { EN } from './i18n/locales/en';
import { RU } from './i18n/locales/ru';
import { ZH_CN } from './i18n/locales/zh-CN';

export type { SupportedLocale, TranslationKey, LocaleMetadata };
export { LOCALE_LABELS };

export const TRANSLATIONS: Record<SupportedLocale, Record<TranslationKey, string>> = {
  'vi-VN': VI_VN,
  en: EN,
  ru: RU,
  'zh-CN': ZH_CN,
};

export function getStoredLocale(): SupportedLocale {
  try {
    const stored = localStorage.getItem('dms_locale');
    if (stored === 'vi-VN' || stored === 'en' || stored === 'ru' || stored === 'zh-CN') {
      return stored;
    }
  } catch {
    // ignore
  }
  return 'vi-VN';
}

export function setStoredLocale(locale: SupportedLocale): void {
  try {
    localStorage.setItem('dms_locale', locale);
  } catch {
    // ignore
  }
}

export function getPreferredLocale(preferences?: Record<string, unknown>): SupportedLocale {
  const pref = preferences?.language ?? preferences?.locale;
  if (pref === 'vi-VN' || pref === 'en' || pref === 'ru' || pref === 'zh-CN') {
    return pref;
  }
  return getStoredLocale();
}

export function getPreferredTimezone(preferences?: Record<string, unknown>): string {
  return typeof preferences?.timezone === 'string' && preferences.timezone.trim()
    ? preferences.timezone
    : Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function getDefaultView(preferences?: Record<string, unknown>): 'list' | 'grid' {
  return preferences?.defaultView === 'grid' ? 'grid' : 'list';
}

export function getNotificationChannelSettings(
  preferences: Record<string, unknown> | undefined,
  category: string,
): { inApp: boolean; email: boolean } {
  const settings = preferences?.notificationSettings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { inApp: true, email: true };
  }

  const categorySettings = (settings as Record<string, unknown>)[category];
  if (!categorySettings || typeof categorySettings !== 'object' || Array.isArray(categorySettings)) {
    return { inApp: true, email: true };
  }

  const channels = categorySettings as Record<string, unknown>;
  return {
    inApp: channels.inApp !== false,
    email: channels.email !== false,
  };
}

export function t(locale: SupportedLocale, key: TranslationKey, ...args: Array<string | number>): string {
  let text = TRANSLATIONS[locale]?.[key] ?? TRANSLATIONS['vi-VN']?.[key] ?? TRANSLATIONS.en?.[key] ?? key;
  if (args.length > 0) {
    args.forEach((val, idx) => {
      text = text.replace(new RegExp(`\\{${idx}\\}`, 'g'), String(val));
    });
  }
  return text;
}

export function formatErrorMessage(error: unknown, locale: SupportedLocale): string {
  if (!error) return t(locale, 'errors.generic');
  if (typeof error === 'string') {
    const key = `errors.${error}` as TranslationKey;
    if (TRANSLATIONS[locale]?.[key]) return t(locale, key);
    return error;
  }
  if (typeof error === 'object' && error !== null) {
    const errObj = error as Record<string, unknown>;
    const resData = (errObj.response as Record<string, unknown> | undefined)?.data as Record<string, unknown> | undefined;
    const code = (resData?.errorCode ?? resData?.code ?? errObj.code ?? errObj.errorCode) as string | undefined;
    if (code) {
      const key = `errors.${code}` as TranslationKey;
      if (TRANSLATIONS[locale]?.[key]) return t(locale, key);
    }
    const message = (resData?.message ?? errObj.message) as string | undefined;
    if (message) {
      const key = `errors.${message}` as TranslationKey;
      if (TRANSLATIONS[locale]?.[key]) return t(locale, key);
      return message;
    }
  }
  return t(locale, 'errors.generic');
}

export function formatDateTime(
  iso: string | null | undefined,
  locale: SupportedLocale = 'en',
  timeZone: string = 'UTC',
): string {
  if (!iso) {
    return '-';
  }

  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export { I18nProvider, useI18n, type I18nContextValue } from './i18nContext';
