import { db } from '@/lib/db';
import type { PaidMark } from '@/utils/driverPayStatus';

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
