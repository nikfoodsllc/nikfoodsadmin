/**
 * Dashboard > Drivers: whether each driver has been paid for a day. Unpaid is the default (nothing stored);
 * marking a day Paid stores { date, driver }. Pure helpers shared by the tab and the API.
 */

export interface PaidMark {
  date: string;
  driver: string;
  paidAt?: string;
  paidBy?: string;
}

export interface PayRow {
  date: string;
  driverName: string;
  driverSerial: string;
  plannedMinutes: number;
  deliveries: number;
  paidMinutes: number;
  total: number;
}

export interface PayFilters {
  driver: string; // '' = all
  date: string; // '' = all days
  status: 'all' | 'paid' | 'unpaid';
}

/** the driver name the dashboard groups by (same rule as the cards) */
export function driverLabel(r: Pick<PayRow, 'driverName' | 'driverSerial'>): string {
  return r.driverName.trim() || (r.driverSerial ? `Driver ${r.driverSerial}` : 'Driver');
}

export const markKey = (date: string, driver: string) => `${date}|${driver}`;

export function filterPayRows<T extends PayRow>(rows: T[], f: PayFilters, paid: Set<string>): T[] {
  return rows.filter((r) => {
    const d = driverLabel(r);
    if (f.driver && d !== f.driver) return false;
    if (f.date && r.date !== f.date) return false;
    const isPaid = paid.has(markKey(r.date, d));
    if (f.status === 'paid' && !isPaid) return false;
    if (f.status === 'unpaid' && isPaid) return false;
    return true;
  });
}

export interface PaySummary {
  driver: string;
  days: number;
  deliveries: number;
  pay: number;
  payPerDay: number;
  costPerDelivery: number;
  deliveriesPerDay: number;
  unpaid: number;
  unpaidDays: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Cards for the rows shown: one per driver plus all drivers, with what is still unpaid. */
export function summarizePayRows(rows: PayRow[], paid: Set<string>): { drivers: PaySummary[]; all: PaySummary } {
  type Acc = { days: Set<string>; unpaidDays: Set<string>; deliveries: number; pay: number; unpaid: number };
  const fresh = (): Acc => ({ days: new Set(), unpaidDays: new Set(), deliveries: 0, pay: 0, unpaid: 0 });
  const by = new Map<string, Acc>();
  const all = fresh();
  for (const r of rows) {
    const d = driverLabel(r);
    const isPaid = paid.has(markKey(r.date, d));
    for (const [acc, dayKey] of [[by.get(d) ?? fresh(), r.date], [all, markKey(r.date, d)]] as Array<[Acc, string]>) {
      acc.days.add(dayKey);
      acc.deliveries += r.deliveries;
      acc.pay += r.total;
      if (!isPaid) {
        acc.unpaid += r.total;
        acc.unpaidDays.add(dayKey);
      }
      if (acc !== all) by.set(d, acc);
    }
  }
  const out = (driver: string, a: Acc): PaySummary => ({
    driver,
    days: a.days.size,
    deliveries: a.deliveries,
    pay: round2(a.pay),
    payPerDay: a.days.size ? round2(a.pay / a.days.size) : 0,
    costPerDelivery: a.deliveries ? round2(a.pay / a.deliveries) : 0,
    deliveriesPerDay: a.days.size ? Math.round((a.deliveries / a.days.size) * 10) / 10 : 0,
    unpaid: round2(a.unpaid),
    unpaidDays: a.unpaidDays.size,
  });
  const drivers = [...by.entries()].map(([d, a]) => out(d, a)).sort((x, y) => y.pay - x.pay || x.driver.localeCompare(y.driver));
  return { drivers, all: out('All drivers', all) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** body of a mark/unmark request; null when invalid */
export function validatePaidBody(raw: unknown): { date: string; driver: string; paid: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as { date?: unknown; driver?: unknown; paid?: unknown };
  if (typeof b.date !== 'string' || !DAY.test(b.date) || Number.isNaN(Date.parse(`${b.date}T12:00:00Z`))) return null;
  if (typeof b.driver !== 'string' || !b.driver.trim() || b.driver.length > 80) return null;
  if (typeof b.paid !== 'boolean') return null;
  return { date: b.date, driver: b.driver.trim(), paid: b.paid };
}

export type PayMetric = 'costPerDelivery' | 'payPerDay' | 'deliveriesPerDay';

export interface PayTrend {
  /** one point per day that had routes, oldest first */
  points: Array<{ key: string; label: string; detail: string }>;
  drivers: string[];
  /** value per driver ('All drivers' included) and day; null = that driver did not drive that day */
  values: (metric: PayMetric, driver: string) => Array<number | null>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const short = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

/** Day-by-day averages for the chart: cost per delivery, pay per day and deliveries per day, per driver and for all drivers. */
export function payTrend(rows: PayRow[]): PayTrend {
  const days = [...new Set(rows.map((r) => r.date))].sort();
  const points = days.map((d) => ({ key: d, label: short(d), detail: `${WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${short(d)}` }));
  const index = new Map(days.map((d, i) => [d, i]));
  type Acc = { pay: number; deliveries: number; drivers: Set<string> };
  const acc = new Map<string, Acc[]>();
  const bucket = (driver: string, i: number): Acc => {
    if (!acc.has(driver)) acc.set(driver, points.map(() => ({ pay: 0, deliveries: 0, drivers: new Set<string>() })));
    return acc.get(driver)![i];
  };
  for (const r of rows) {
    const i = index.get(r.date)!;
    const d = driverLabel(r);
    for (const name of [d, 'All drivers']) {
      const b = bucket(name, i);
      b.pay += r.total;
      b.deliveries += r.deliveries;
      b.drivers.add(d);
    }
  }
  const drivers = [...acc.keys()].filter((k) => k !== 'All drivers').sort();
  return {
    points,
    drivers,
    values: (metric, driver) =>
      (acc.get(driver) ?? points.map(() => ({ pay: 0, deliveries: 0, drivers: new Set<string>() }))).map((b) => {
        if (b.drivers.size === 0) return null;
        if (metric === 'costPerDelivery') return b.deliveries ? round2(b.pay / b.deliveries) : null;
        // per driver day: for 'All drivers' the average over the drivers who drove that day
        if (metric === 'payPerDay') return round2(b.pay / b.drivers.size);
        return Math.round((b.deliveries / b.drivers.size) * 10) / 10;
      }),
  };
}

/** body of a bulk mark request: { items: [{ date, driver }], paid }; at most 200 days, duplicates dropped. null when invalid */
export function validateBulkPaidBody(raw: unknown): { items: Array<{ date: string; driver: string }>; paid: boolean } | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as { items?: unknown; paid?: unknown };
  if (typeof b.paid !== 'boolean' || !Array.isArray(b.items) || b.items.length === 0 || b.items.length > 200) return null;
  const seen = new Set<string>();
  const items: Array<{ date: string; driver: string }> = [];
  for (const it of b.items) {
    const one = validatePaidBody({ ...(it as object), paid: b.paid });
    if (!one) return null;
    const key = markKey(one.date, one.driver);
    if (!seen.has(key)) {
      seen.add(key);
      items.push({ date: one.date, driver: one.driver });
    }
  }
  return { items, paid: b.paid };
}

/** An admin's correction of one driver's day: any of paid time (minutes), deliveries and pay; a missing one keeps the planned value. */
export interface DayOverride {
  date: string;
  driver: string;
  paidMinutes?: number;
  deliveries?: number;
  pay?: number;
  note?: string;
  by?: string;
  at?: string;
}

export interface OverriddenRow extends PayRow {
  overridden?: { paidMinutes: number; deliveries: number; total: number; by?: string; at?: string; note?: string };
}

const round2o = (n: number) => Math.round(n * 100) / 100;

/**
 * The route rows with the overrides applied. A driver's day with an override becomes ONE row (if that driver had several routes
 * that day they are added up first); pay = the typed pay, else the (edited) time and deliveries at that day's rates.
 */
export function applyOverrides<T extends PayRow>(rows: T[], overrides: DayOverride[], ratesFor: (date: string) => { hourlyRate: number; perDelivery: number }): Array<T & OverriddenRow> {
  const byKey = new Map(overrides.map((o) => [markKey(o.date, o.driver), o]));
  const out: Array<T & OverriddenRow> = [];
  const merged = new Map<string, T & OverriddenRow>();
  for (const r of rows) {
    const key = markKey(r.date, driverLabel(r));
    const o = byKey.get(key);
    if (!o) {
      out.push(r);
      continue;
    }
    const prev = merged.get(key);
    if (prev) {
      prev.plannedMinutes += r.plannedMinutes;
      prev.paidMinutes += r.paidMinutes;
      prev.deliveries += r.deliveries;
      prev.total = round2o(prev.total + r.total);
    } else {
      const copy = { ...r };
      merged.set(key, copy);
      out.push(copy);
    }
  }
  for (const [key, row] of merged) {
    const o = byKey.get(key)!;
    const original = { paidMinutes: row.paidMinutes, deliveries: row.deliveries, total: row.total };
    const rates = ratesFor(row.date);
    row.paidMinutes = o.paidMinutes ?? row.paidMinutes;
    row.deliveries = o.deliveries ?? row.deliveries;
    row.total = o.pay ?? round2o((row.paidMinutes / 60) * rates.hourlyRate + row.deliveries * rates.perDelivery);
    row.overridden = { ...original, by: o.by, at: o.at, note: o.note };
  }
  return out;
}

/** body of an override request; clear = every value missing/null. null when invalid */
export function validateOverrideBody(raw: unknown): { date: string; driver: string; paidMinutes?: number; deliveries?: number; pay?: number; note?: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const base = validatePaidBody({ date: b.date, driver: b.driver, paid: true });
  if (!base) return null;
  const num = (v: unknown, max: number, integer: boolean): number | undefined | false => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) return false;
    if (integer && !Number.isInteger(v)) return false;
    return integer ? v : Math.round(v * 100) / 100;
  };
  const paidMinutes = num(b.paidMinutes, 24 * 60, true);
  const deliveries = num(b.deliveries, 500, true);
  const pay = num(b.pay, 5000, false);
  if (paidMinutes === false || deliveries === false || pay === false) return null;
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 200) : undefined;
  return {
    date: base.date,
    driver: base.driver,
    ...(paidMinutes !== undefined ? { paidMinutes } : {}),
    ...(deliveries !== undefined ? { deliveries } : {}),
    ...(pay !== undefined ? { pay } : {}),
    ...(note ? { note } : {}),
  };
}

export type DriverPeriod = 'thisWeek' | 'lastWeek' | 'last4Weeks';

/** Driver weeks run Monday to Sunday. This week = this Monday..Sunday; last week = the one before; last 4 weeks = this week and the 3 before. */
export function driverPeriodRange(period: DriverPeriod, today: string): { from: string; to: string } {
  const t = new Date(`${today}T12:00:00Z`);
  const monday = new Date(t);
  monday.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  const day = (base: Date, add: number) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + add);
    return d.toISOString().slice(0, 10);
  };
  if (period === 'lastWeek') return { from: day(monday, -7), to: day(monday, -1) };
  if (period === 'last4Weeks') return { from: day(monday, -21), to: day(monday, 6) };
  return { from: day(monday, 0), to: day(monday, 6) };
}
