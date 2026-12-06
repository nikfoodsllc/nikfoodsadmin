/**
 * Date filter for Admin > Catering > Requests. It filters by the EVENT date (the day the customer wants the food),
 * because that is what the team plans around; days are Pacific 'YYYY-MM-DD' text, compared as text.
 */
import { pacificToday } from '@/utils/abandonedCheckouts';

export type CateringDatePreset = 'all' | 'upcoming' | 'today' | 'tomorrow' | 'next7' | 'month' | 'nextMonth' | 'past' | 'custom';

export const CATERING_DATE_PRESETS: { value: CateringDatePreset; label: string }[] = [
  { value: 'all', label: 'All dates' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'next7', label: 'Next 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'nextMonth', label: 'Next month' },
  { value: 'past', label: 'Past' },
  { value: 'custom', label: 'Custom' },
];

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function monthBounds(day: string, offset: number): { from: string; to: string } {
  const [y, m] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1, 12));
  const last = new Date(Date.UTC(y, m + offset, 0, 12));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/** Inclusive range for a preset; an open end is ''. null = no filter. */
export function dateRangeFor(preset: CateringDatePreset, today: string, custom: { from: string; to: string } = { from: '', to: '' }): { from: string; to: string } | null {
  switch (preset) {
    case 'all': return null;
    case 'upcoming': return { from: today, to: '' };
    case 'today': return { from: today, to: today };
    case 'tomorrow': return { from: addDays(today, 1), to: addDays(today, 1) };
    case 'next7': return { from: today, to: addDays(today, 6) };
    case 'month': return monthBounds(today, 0);
    case 'nextMonth': return monthBounds(today, 1);
    case 'past': return { from: '', to: addDays(today, -1) };
    case 'custom': {
      const from = isRealDay(custom.from) ? custom.from : '';
      const to = isRealDay(custom.to) ? custom.to : '';
      return from || to ? { from, to } : null;
    }
  }
}

/** Why a custom range cannot be used ('' = fine). */
export function customRangeProblem(from: string, to: string): string {
  if (from && !isRealDay(from)) return 'Pick a real "from" date';
  if (to && !isRealDay(to)) return 'Pick a real "to" date';
  if (from && to && from > to) return '"From" is after "to"';
  return '';
}

/** Requests with no event date never match a filter (they show under All dates). */
export function inDateRange(eventDate: string, range: { from: string; to: string } | null): boolean {
  if (!range) return true;
  if (!isRealDay(eventDate)) return false;
  if (range.from && eventDate < range.from) return false;
  if (range.to && eventDate > range.to) return false;
  return true;
}

/** Filtered lists read in event order: soonest first, except Past (most recent first). Without a filter the order is kept. */
export function sortForPreset<T extends { eventDate: string; eventTime?: string }>(rows: T[], preset: CateringDatePreset): T[] {
  if (preset === 'all') return rows;
  const dir = preset === 'past' ? -1 : 1;
  return [...rows].sort((a, b) => dir * (a.eventDate.localeCompare(b.eventDate) || (a.eventTime ?? '').localeCompare(b.eventTime ?? '')));
}

export const cateringToday = (now: Date = new Date()): string => pacificToday(now);
