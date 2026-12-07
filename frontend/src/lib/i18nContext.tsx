import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  type SupportedLocale,
  type TranslationKey,
  getStoredLocale,
  setStoredLocale,
  t as rawT,
  formatDateTime as rawFormatDateTime,
} from './i18n';
import { useAuth } from './auth';

export interface I18nTranslateFn {
  (key: TranslationKey, ...args: Array<string | number>): string;
  (locale: SupportedLocale, key: TranslationKey, ...args: Array<string | number>): string;
}

export type I18nContextValue = {
  locale: SupportedLocale;
  setLocale: (newLocale: SupportedLocale) => void;
  t: I18nTranslateFn;
  formatDateTime: (iso: string | null | undefined, timeZone?: string) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

const isLocale = (val: string): val is SupportedLocale =>
  val === 'vi-VN' || val === 'en' || val === 'ru' || val === 'zh-CN';

const createTranslateFn = (currentLocale: SupportedLocale): I18nTranslateFn => {
  return ((first: SupportedLocale | TranslationKey, ...rest: unknown[]) => {
    if (isLocale(first)) {
      const [key, ...args] = rest as [TranslationKey, ...Array<string | number>];
      return rawT(first, key, ...args);
    }
    return rawT(currentLocale, first as TranslationKey, ...(rest as Array<string | number>));
  }) as I18nTranslateFn;
};

export function I18nProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const { profile, authenticated, updatePreferences } = useAuth();
  const [locale, setLocaleState] = useState<SupportedLocale>(() => {
    return getStoredLocale();
  });

  // Sync when profile preferences load from backend, unless user explicitly selected in session
  useEffect(() => {
    const prefLang = profile?.preferences?.language ?? profile?.preferences?.locale;
    if (prefLang === 'vi-VN' || prefLang === 'en' || prefLang === 'ru' || prefLang === 'zh-CN') {
      const stored = localStorage.getItem('dms_locale');
      if (!stored) {
        setLocaleState(prefLang);
        setStoredLocale(prefLang);
      }
    }
  }, [profile?.preferences]);

  const setLocale = (newLocale: SupportedLocale) => {
    setLocaleState(newLocale);
    setStoredLocale(newLocale);
    if (authenticated) {
      updatePreferences({ language: newLocale, locale: newLocale }).catch(() => {});
    }
  };

  const timeZone = useMemo(() => {
    const tz = profile?.preferences?.timezone;
    return typeof tz === 'string' && tz.trim() ? tz : Intl.DateTimeFormat().resolvedOptions().timeZone;
  }, [profile?.preferences?.timezone]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: createTranslateFn(locale),
      formatDateTime: (iso: string | null | undefined, customTz?: string) =>
        rawFormatDateTime(iso, locale, customTz ?? timeZone),
    }),
    [locale, timeZone],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    const stored = getStoredLocale();
    return {
      locale: stored,
      setLocale: () => {},
      t: createTranslateFn(stored),
      formatDateTime: (iso: string | null | undefined, customTz?: string) =>
        rawFormatDateTime(iso, stored, customTz ?? 'UTC'),
    };
  }
  return context;
}
