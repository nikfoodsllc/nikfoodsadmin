import { db } from '@/lib/db';
import type { DayOverride, PaidMark } from '@/utils/driverPayStatus';

/** Dashboard > Drivers paid marks: one document per driver and day that was marked Paid (unpaid = no document). */
const COLLECTION = 'driverPayStatus';

interface PaidDoc {
  date: string;
  driver: string;
  paidAt: Date;
  paidBy: string;
}

let indexed = false;
async function collection() {
  const conn = await db.getDb();
  const c = conn.collection<PaidDoc>(COLLECTION);
  if (!indexed) {
    await c.createIndex({ date: 1, driver: 1 }, { unique: true }).catch(() => undefined);
    indexed = true;
  }
  return c;
}

export async function loadPaidMarks(from: string, to: string): Promise<PaidMark[]> {
  const c = await collection();
  const docs = await c.find({ date: { $gte: from, $lte: to } }).toArray();
  return docs.map((d) => ({ date: d.date, driver: d.driver, paidAt: d.paidAt?.toISOString(), paidBy: d.paidBy }));
}

export async function setPaidMark(date: string, driver: string, paid: boolean, by: string): Promise<PaidMark | null> {
  const c = await collection();
  if (!paid) {
    await c.deleteOne({ date, driver });
    return null;
  }
  const paidAt = new Date();
  await c.updateOne({ date, driver }, { $set: { paidAt, paidBy: by } }, { upsert: true });
  return { date, driver, paidAt: paidAt.toISOString(), paidBy: by };
}

/** Marks many driver days at once (Paid stores them, Unpaid removes them). */
export async function setPaidMarks(items: Array<{ date: string; driver: string }>, paid: boolean, by: string): Promise<PaidMark[]> {
  const c = await collection();
  if (!paid) {
    await c.deleteMany({ $or: items.map((i) => ({ date: i.date, driver: i.driver })) });
    return [];
  }
  const paidAt = new Date();
  await c.bulkWrite(items.map((i) => ({ updateOne: { filter: { date: i.date, driver: i.driver }, update: { $set: { paidAt, paidBy: by } }, upsert: true } })));
  return items.map((i) => ({ ...i, paidAt: paidAt.toISOString(), paidBy: by }));
}

/** Admin corrections of a driver's day (time, deliveries, pay): one document per driver and day. */
const OVERRIDES = 'driverPayOverrides';

interface OverrideDoc {
  date: string;
  driver: string;
  paidMinutes?: number;
  deliveries?: number;
  pay?: number;
  note?: string;
  by: string;
  at: Date;
}

let overridesIndexed = false;
async function overrides() {
  const conn = await db.getDb();
  const c = conn.collection<OverrideDoc>(OVERRIDES);
  if (!overridesIndexed) {
    await c.createIndex({ date: 1, driver: 1 }, { unique: true }).catch(() => undefined);
    overridesIndexed = true;
  }
  return c;
}

export async function loadOverrides(from: string, to: string): Promise<DayOverride[]> {
  const c = await overrides();
  const docs = await c.find({ date: { $gte: from, $lte: to } }).toArray();
  return docs.map((d) => ({
    date: d.date,
    driver: d.driver,
    ...(typeof d.paidMinutes === 'number' ? { paidMinutes: d.paidMinutes } : {}),
    ...(typeof d.deliveries === 'number' ? { deliveries: d.deliveries } : {}),
    ...(typeof d.pay === 'number' ? { pay: d.pay } : {}),
    ...(d.note ? { note: d.note } : {}),
    by: d.by,
    at: d.at?.toISOString(),
  }));
}

/** Saves the correction, or removes it when no value is given (back to the planned numbers). */
export async function saveOverride(o: { date: string; driver: string; paidMinutes?: number; deliveries?: number; pay?: number; note?: string }, by: string): Promise<DayOverride | null> {
  const c = await overrides();
  if (o.paidMinutes === undefined && o.deliveries === undefined && o.pay === undefined) {
    await c.deleteOne({ date: o.date, driver: o.driver });
    return null;
  }
  const at = new Date();
  const set: Partial<OverrideDoc> = { by, at };
  const unset: Record<string, ''> = {};
  for (const k of ['paidMinutes', 'deliveries', 'pay', 'note'] as const) {
    if (o[k] !== undefined) (set as Record<string, unknown>)[k] = o[k];
    else unset[k] = '';
  }
  await c.updateOne({ date: o.date, driver: o.driver }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
  return { ...o, by, at: at.toISOString() };
}
