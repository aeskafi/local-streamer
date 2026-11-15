import {
  gregorianToJalali,
  jalaliMonthLength,
  jalaliToGregorian,
} from './jalali';
import type { CalendarSystemId, UiLocale } from '../../types/ipc';

export * from './jalali';

/** A calendar date expressed in a specific calendar system (month is 1-12). */
export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

export interface CalendarCell {
  /** Date in the *displayed* calendar system. */
  civil: CivilDate;
  /** Local-midnight JS Date for this cell. */
  date: Date;
  /** Gregorian local key `YYYY-MM-DD`, stable regardless of display calendar. */
  key: string;
  inMonth: boolean;
}

const JALALI_MONTHS_FA = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

const JALALI_MONTHS_EN = [
  'Farvardin',
  'Ordibehesht',
  'Khordad',
  'Tir',
  'Mordad',
  'Shahrivar',
  'Mehr',
  'Aban',
  'Azar',
  'Dey',
  'Bahman',
  'Esfand',
];

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Formats an integer using Persian digits when locale is `fa`. */
export function formatNumber(value: number | string, locale: UiLocale): string {
  const s = String(value);
  if (locale !== 'fa') return s;
  return s.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function toCivil(date: Date, system: CalendarSystemId): CivilDate {
  if (system === 'jalali') {
    return gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/** Converts a civil date in `system` to a local-midnight JS Date. */
export function fromCivil(civil: CivilDate, system: CalendarSystemId): Date {
  if (system === 'jalali') {
    const g = jalaliToGregorian(civil.year, civil.month, civil.day);
    return new Date(g.year, g.month - 1, g.day);
  }
  return new Date(civil.year, civil.month - 1, civil.day);
}

export function daysInMonth(system: CalendarSystemId, year: number, month: number): number {
  if (system === 'jalali') return jalaliMonthLength(year, month);
  return new Date(year, month, 0).getDate();
}

export function addMonths(
  system: CalendarSystemId,
  year: number,
  month: number,
  delta: number
): { year: number; month: number } {
  const zero = year * 12 + (month - 1) + delta;
  return { year: Math.floor(zero / 12), month: (((zero % 12) + 12) % 12) + 1 };
}

export function monthName(system: CalendarSystemId, month: number, locale: UiLocale): string {
  if (system === 'jalali') {
    return (locale === 'fa' ? JALALI_MONTHS_FA : JALALI_MONTHS_EN)[month - 1];
  }
  const ref = new Date(2024, month - 1, 1);
  return new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-ca-gregory-nu-latn' : 'en-US', {
    month: 'long',
  }).format(ref);
}

export function formatMonthTitle(
  system: CalendarSystemId,
  year: number,
  month: number,
  locale: UiLocale
): string {
  return `${monthName(system, month, locale)} ${formatNumber(year, locale)}`;
}

/** Weekday labels ordered starting at `weekStartsOn`. */
export function weekdayLabels(locale: UiLocale, weekStartsOn: number): string[] {
  // 2023-01-01 is a Sunday.
  const fmt = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-nu-latn' : 'en-US', {
    weekday: 'short',
  });
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dow = (weekStartsOn + i) % 7;
    out.push(fmt.format(new Date(2023, 0, 1 + dow)));
  }
  return out;
}

/** Builds rows of 7 cells covering the given month of `system`. */
export function monthGrid(
  system: CalendarSystemId,
  year: number,
  month: number,
  weekStartsOn: number
): CalendarCell[][] {
  const first = fromCivil({ year, month, day: 1 }, system);
  const dim = daysInMonth(system, year, month);
  const offset = (first.getDay() - weekStartsOn + 7) % 7;
  const rows = Math.ceil((offset + dim) / 7);
  const gridStart = addLocalDays(first, -offset);

  const grid: CalendarCell[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: CalendarCell[] = [];
    for (let c = 0; c < 7; c += 1) {
      const date = addLocalDays(gridStart, r * 7 + c);
      const civil = toCivil(date, system);
      row.push({
        civil,
        date,
        key: localDateKey(date),
        inMonth: civil.year === year && civil.month === month,
      });
    }
    grid.push(row);
  }
  return grid;
}

/** Human readable date + time in the user's preferred calendar. */
export function formatDateTime(
  date: Date,
  system: CalendarSystemId,
  locale: UiLocale,
  withTime = true
): string {
  const c = toCivil(date, system);
  const datePart = `${formatNumber(c.day, locale)} ${monthName(system, c.month, locale)} ${formatNumber(c.year, locale)}`;
  if (!withTime) return datePart;
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${datePart} — ${formatNumber(`${hh}:${mm}`, locale)}`;
}
