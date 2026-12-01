import { describe, expect, it } from 'vitest';
import { validateBulkPaidBody, payTrend, driverLabel, filterPayRows, markKey, summarizePayRows, validatePaidBody } from './driverPayStatus';

const row = (date: string, driverName: string, deliveries: number, total: number) => ({ date, driverName, driverSerial: '001', plannedMinutes: 300, deliveries, paidMinutes: 330, total });
const rows = [row('2026-11-24', 'Pawan', 28, 183.75), row('2026-11-24', 'Seattle', 31, 216.5), row('2026-11-20', 'Pawan', 33, 217.75), row('2026-11-20', '', 10, 100)];

describe('driver pay status', () => {
  it('labels and keys', () => {
    expect(driverLabel(rows[3])).toBe('Driver 001');
    expect(markKey('2026-11-24', 'Pawan')).toBe('2026-11-24|Pawan');
  });
  it('filters by driver, date and paid status', () => {
    const paid = new Set([markKey('2026-11-24', 'Pawan')]);
    expect(filterPayRows(rows, { driver: 'Pawan', date: '', status: 'all' }, paid)).toHaveLength(2);
    expect(filterPayRows(rows, { driver: '', date: '2026-11-24', status: 'all' }, paid)).toHaveLength(2);
    expect(filterPayRows(rows, { driver: '', date: '', status: 'paid' }, paid)).toEqual([rows[0]]);
    expect(filterPayRows(rows, { driver: 'Pawan', date: '', status: 'unpaid' }, paid)).toEqual([rows[2]]);
  });
  it('cards add up and show what is unpaid', () => {
    const paid = new Set([markKey('2026-11-24', 'Pawan')]);
    const s = summarizePayRows(rows, paid);
    const pawan = s.drivers.find((d) => d.driver === 'Pawan')!;
    expect(pawan).toMatchObject({ days: 2, deliveries: 61, pay: 401.5, unpaid: 217.75, unpaidDays: 1, payPerDay: 200.75 });
    expect(s.all).toMatchObject({ days: 4, deliveries: 102, pay: 718, unpaid: 534.25, unpaidDays: 3 });
    expect(summarizePayRows([], paid).all).toMatchObject({ days: 0, pay: 0, payPerDay: 0, costPerDelivery: 0 });
  });
  it('validates mark requests', () => {
    expect(validatePaidBody({ date: '2026-11-24', driver: ' Pawan ', paid: true })).toEqual({ date: '2026-11-24', driver: 'Pawan', paid: true });
    expect(validatePaidBody({ date: '2026-13-45', driver: 'P', paid: true })).toBeNull();
    expect(validatePaidBody({ date: '2026-11-24', driver: '', paid: true })).toBeNull();
    expect(validatePaidBody({ date: '2026-11-24', driver: 'P', paid: 'yes' })).toBeNull();
    expect(validatePaidBody(null)).toBeNull();
  });
});

describe('payTrend', () => {
  it('weekly points (Sat-Fri) for 4 weeks, gaps where a driver did not drive', () => {
    const t = payTrend(rows, { from: '2026-11-03', to: '2026-11-30' });
    expect(t.byWeek).toBe(true);
    expect(t.points.map((p) => p.key)).toEqual(['2026-10-31', '2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28']);
    expect(t.drivers).toEqual(['Driver 001', 'Pawan', 'Seattle']);
    // Nov 20 is in the week of Nov 14, Nov 24 in the week of Nov 21
    expect(t.values('payPerDay', 'Pawan')).toEqual([null, null, 217.75, 183.75, null]);
    expect(t.values('costPerDelivery', 'Seattle')).toEqual([null, null, null, 6.98, null]);
    expect(t.values('deliveriesPerDay', 'All drivers')).toEqual([null, null, 21.5, 29.5, null]);
    expect(t.values('payPerDay', 'Nobody')).toEqual([null, null, null, null, null]);
  });
  it('daily points for 14 days or less', () => {
    const t = payTrend(rows, { from: '2026-11-20', to: '2026-11-24' });
    expect(t.byWeek).toBe(false);
    expect(t.points).toHaveLength(5);
    expect(t.values('payPerDay', 'All drivers')).toEqual([158.88, null, null, null, 200.13]);
  });
});

describe('validateBulkPaidBody', () => {
  it('accepts a list, drops duplicates, refuses bad items and empty or huge lists', () => {
    expect(validateBulkPaidBody({ paid: true, items: [{ date: '2026-11-24', driver: 'Pawan' }, { date: '2026-11-24', driver: ' Pawan' }, { date: '2026-11-20', driver: 'Pawan' }] }))
      .toEqual({ paid: true, items: [{ date: '2026-11-24', driver: 'Pawan' }, { date: '2026-11-20', driver: 'Pawan' }] });
    expect(validateBulkPaidBody({ paid: true, items: [{ date: 'x', driver: 'P' }] })).toBeNull();
    expect(validateBulkPaidBody({ paid: true, items: [] })).toBeNull();
    expect(validateBulkPaidBody({ paid: 'y', items: [{ date: '2026-11-24', driver: 'P' }] })).toBeNull();
    expect(validateBulkPaidBody({ paid: false, items: Array.from({ length: 201 }, () => ({ date: '2026-11-24', driver: 'P' })) })).toBeNull();
  });
});
