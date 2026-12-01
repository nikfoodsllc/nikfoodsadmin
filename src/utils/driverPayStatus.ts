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
  /** one point per kitchen week (Sat-Fri), or per day for a period of 14 days or less */
  points: Array<{ key: string; label: string; detail: string }>;
  byWeek: boolean;
  drivers: string[];
  /** value per driver ('All drivers' included) and point; null = that driver did not drive then */
  values: (metric: PayMetric, driver: string) => Array<number | null>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
function shift(day: string, n: number): string {
  const t = new Date(`${day}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
const weekStart = (day: string) => shift(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 1) % 7));

/** Averages over time for the charts: cost per delivery, pay per day and deliveries per day, per driver and for all drivers. */
export function payTrend(rows: PayRow[], range: { from: string; to: string }): PayTrend {
  const spanDays = Math.round((Date.parse(`${range.to}T12:00:00Z`) - Date.parse(`${range.from}T12:00:00Z`)) / 86_400_000) + 1;
  const byWeek = spanDays > 14;
  const points: PayTrend['points'] = [];
  for (let d = byWeek ? weekStart(range.from) : range.from; d <= range.to; d = shift(d, byWeek ? 7 : 1)) {
    points.push({ key: d, label: short(d), detail: byWeek ? `Week of ${short(d)} – ${short(shift(d, 6))}` : short(d) });
  }
  const index = new Map(points.map((p, i) => [p.key, i]));
  type Acc = { pay: number; deliveries: number; days: Set<string> };
  const acc = new Map<string, Acc[]>();
  const bucket = (driver: string, i: number): Acc => {
    if (!acc.has(driver)) acc.set(driver, points.map(() => ({ pay: 0, deliveries: 0, days: new Set<string>() })));
    return acc.get(driver)![i];
  };
  for (const r of rows) {
    const i = index.get(byWeek ? weekStart(r.date) : r.date);
    if (i === undefined) continue;
    const d = driverLabel(r);
    for (const [name, dayKey] of [[d, r.date], ['All drivers', markKey(r.date, d)]] as Array<[string, string]>) {
      const b = bucket(name, i);
      b.pay += r.total;
      b.deliveries += r.deliveries;
      b.days.add(dayKey);
    }
  }
  const drivers = [...acc.keys()].filter((k) => k !== 'All drivers').sort();
  return {
    points,
    byWeek,
    drivers,
    values: (metric, driver) =>
      (acc.get(driver) ?? points.map(() => ({ pay: 0, deliveries: 0, days: new Set<string>() }))).map((b) => {
        if (b.days.size === 0) return null;
        if (metric === 'costPerDelivery') return b.deliveries ? round2(b.pay / b.deliveries) : null;
        if (metric === 'payPerDay') return round2(b.pay / b.days.size);
        return Math.round((b.deliveries / b.days.size) * 10) / 10;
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
