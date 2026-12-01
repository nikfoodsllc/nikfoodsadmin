import { describe, expect, it } from 'vitest';
import { driverPeriodRange, applyOverrides, validateOverrideBody, validateBulkPaidBody, payTrend, driverLabel, filterPayRows, markKey, summarizePayRows, validatePaidBody } from './driverPayStatus';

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
  it('one point per day with routes, gaps where a driver did not drive', () => {
    const t = payTrend(rows);
    expect(t.points.map((p) => p.key)).toEqual(['2026-11-20', '2026-11-24']);
    expect(t.points[1].detail).toBe('Tue, Nov 24');
    expect(t.drivers).toEqual(['Driver 001', 'Pawan', 'Seattle']);
    expect(t.values('payPerDay', 'Pawan')).toEqual([217.75, 183.75]);
    expect(t.values('payPerDay', 'Seattle')).toEqual([null, 216.5]);
    expect(t.values('costPerDelivery', 'Seattle')).toEqual([null, 6.98]);
    expect(t.values('payPerDay', 'All drivers')).toEqual([158.88, 200.13]);
    expect(t.values('deliveriesPerDay', 'All drivers')).toEqual([21.5, 29.5]);
    expect(t.values('payPerDay', 'Nobody')).toEqual([null, null]);
    expect(payTrend([]).points).toEqual([]);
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

describe('day overrides', () => {
  const rates = () => ({ hourlyRate: 19, perDelivery: 3 });
  it('typed pay wins; time/deliveries alone recompute the pay; untouched rows unchanged', () => {
    const r = applyOverrides(rows, [
      { date: '2026-11-24', driver: 'Pawan', paidMinutes: 360, deliveries: 30 },
      { date: '2026-11-20', driver: 'Pawan', pay: 250, by: 'Shrey' },
    ], rates);
    const p24 = r.find((x) => x.date === '2026-11-24' && x.driverName === 'Pawan')!;
    expect(p24).toMatchObject({ paidMinutes: 360, deliveries: 30, total: 204 });
    expect(p24.overridden).toMatchObject({ paidMinutes: 330, deliveries: 28, total: 183.75 });
    const p20 = r.find((x) => x.date === '2026-11-20' && x.driverName === 'Pawan')!;
    expect(p20).toMatchObject({ paidMinutes: 330, deliveries: 33, total: 250 });
    expect(r.find((x) => x.driverName === 'Seattle')!.overridden).toBeUndefined();
    expect(r).toHaveLength(rows.length);
    expect(rows[0].total).toBe(183.75);
  });
  it('two routes of the same driver and day become one edited row', () => {
    const two = [row('2026-11-24', 'Pawan', 10, 100), row('2026-11-24', 'Pawan', 5, 50)];
    const r = applyOverrides(two, [{ date: '2026-11-24', driver: 'Pawan', deliveries: 20 }], rates);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ deliveries: 20, paidMinutes: 660, total: 269 });
    expect(r[0].overridden).toMatchObject({ deliveries: 15, total: 150 });
  });
  it('validates', () => {
    expect(validateOverrideBody({ date: '2026-11-24', driver: 'Pawan', paidMinutes: 360, deliveries: 30, pay: 204.555, note: ' late start ' }))
      .toEqual({ date: '2026-11-24', driver: 'Pawan', paidMinutes: 360, deliveries: 30, pay: 204.56, note: 'late start' });
    expect(validateOverrideBody({ date: '2026-11-24', driver: 'Pawan' })).toEqual({ date: '2026-11-24', driver: 'Pawan' });
    expect(validateOverrideBody({ date: '2026-11-24', driver: 'Pawan', deliveries: 2.5 })).toBeNull();
    expect(validateOverrideBody({ date: '2026-11-24', driver: 'Pawan', pay: -1 })).toBeNull();
    expect(validateOverrideBody({ date: '2026-11-24', driver: 'Pawan', paidMinutes: 2000 })).toBeNull();
    expect(validateOverrideBody({ date: 'bad', driver: 'Pawan' })).toBeNull();
  });
});

describe('driverPeriodRange (weeks run Monday to Sunday)', () => {
  it('this week, last week, last 4 weeks', () => {
    expect(driverPeriodRange('thisWeek', '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-06' }); // Monday
    expect(driverPeriodRange('thisWeek', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-06' }); // Sunday
    expect(driverPeriodRange('thisWeek', '2026-12-02')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(driverPeriodRange('lastWeek', '2026-12-02')).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(driverPeriodRange('last4Weeks', '2026-12-02')).toEqual({ from: '2026-11-09', to: '2026-12-06' });
  });
});
