import { describe, expect, it } from 'vitest';
import { addDays, customRangeProblem, dateRangeFor, inDateRange, sortForPreset } from './cateringDates';

const T = '2026-12-05';

describe('catering date filter', () => {
  it('builds the preset ranges', () => {
    expect(dateRangeFor('all', T)).toBeNull();
    expect(dateRangeFor('today', T)).toEqual({ from: T, to: T });
    expect(dateRangeFor('tomorrow', T)).toEqual({ from: '2026-12-06', to: '2026-12-06' });
    expect(dateRangeFor('next7', T)).toEqual({ from: T, to: '2026-12-11' });
    expect(dateRangeFor('upcoming', T)).toEqual({ from: T, to: '' });
    expect(dateRangeFor('past', T)).toEqual({ from: '', to: '2026-12-04' });
    expect(dateRangeFor('month', T)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(dateRangeFor('nextMonth', T)).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(dateRangeFor('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
  it('custom ranges: either end optional, bad dates ignored', () => {
    expect(dateRangeFor('custom', T, { from: '2026-12-10', to: '' })).toEqual({ from: '2026-12-10', to: '' });
    expect(dateRangeFor('custom', T, { from: '', to: '' })).toBeNull();
    expect(dateRangeFor('custom', T, { from: '2026-02-31', to: '' })).toBeNull();
    expect(customRangeProblem('2026-12-10', '2026-12-01')).toMatch(/after/);
    expect(customRangeProblem('2026-12-10', '2026-12-10')).toBe('');
    expect(customRangeProblem('', '')).toBe('');
  });
  it('matches inclusively and drops requests without a date', () => {
    const r = { from: '2026-12-05', to: '2026-12-07' };
    expect(inDateRange('2026-12-05', r)).toBe(true);
    expect(inDateRange('2026-12-07', r)).toBe(true);
    expect(inDateRange('2026-12-04', r)).toBe(false);
    expect(inDateRange('2026-12-08', r)).toBe(false);
    expect(inDateRange('', r)).toBe(false);
    expect(inDateRange('soon', r)).toBe(false);
    expect(inDateRange('', null)).toBe(true);
    expect(inDateRange('2030-01-01', { from: T, to: '' })).toBe(true);
  });
  it('sorts by event day and time, Past newest first, All untouched', () => {
    const rows = [{ eventDate: '2026-12-09', eventTime: '18:00' }, { eventDate: '2026-12-06', eventTime: '12:00' }, { eventDate: '2026-12-09', eventTime: '11:00' }];
    expect(sortForPreset(rows, 'upcoming').map((r) => r.eventDate + r.eventTime)).toEqual(['2026-12-0612:00', '2026-12-0911:00', '2026-12-0918:00']);
    expect(sortForPreset(rows, 'past')[0].eventDate).toBe('2026-12-09');
    expect(sortForPreset(rows, 'all')).toBe(rows);
  });
  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
