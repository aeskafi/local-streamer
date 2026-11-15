import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { en, type TranslationKey } from './en';
import { fa } from './fa';
import {
  formatDateTime as formatDateTimeInCalendar,
  formatNumber,
} from '../lib/calendar';
import type { CalendarSystemId, UiLocale, UiPreferences } from '../types/ipc';

export type { TranslationKey } from './en';

const DICTIONARIES: Record<UiLocale, Record<TranslationKey, string>> = { en, fa };

export function translate(
  locale: UiLocale,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const template = DICTIONARIES[locale]?.[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_m, name: string) =>
    vars[name] !== undefined ? formatNumber(vars[name], locale) : `{${name}}`
  );
}

export interface I18nValue {
  locale: UiLocale;
  dir: 'ltr' | 'rtl';
  calendarSystem: CalendarSystemId;
  weekStartsOn: number;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  /** Localizes digits (Persian digits when locale is `fa`). */
  n: (value: number | string) => string;
  /** Formats a date in the user's preferred calendar system (Gregorian or Jalali). */
  formatDate: (date: Date, withTime?: boolean) => string;
}

function buildValue(prefs: UiPreferences): I18nValue {
  const { locale, calendarSystem, weekStartsOn } = prefs;
  return {
    locale,
    dir: locale === 'fa' ? 'rtl' : 'ltr',
    calendarSystem,
    weekStartsOn,
    t: (key, vars) => translate(locale, key, vars),
    n: (value) => formatNumber(value, locale),
    formatDate: (date, withTime = true) =>
      formatDateTimeInCalendar(date, calendarSystem, locale, withTime),
  };
}

const I18nContext = createContext<I18nValue>(
  buildValue({ locale: 'en', calendarSystem: 'gregorian', weekStartsOn: 0 })
);

export const I18nProvider: React.FC<{ preferences: UiPreferences; children: React.ReactNode }> = ({
  preferences,
  children,
}) => {
  const value = useMemo(
    () => buildValue(preferences),
    [preferences.locale, preferences.calendarSystem, preferences.weekStartsOn]
  );

  useEffect(() => {
    const root = document.documentElement;
    root.lang = value.locale;
    root.dir = value.dir;
  }, [value.locale, value.dir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
