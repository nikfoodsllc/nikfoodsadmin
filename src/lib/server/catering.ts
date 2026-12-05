import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import {
  DEFAULT_CATERING_FORM,
  answerByRole,
  itemsTotal,
  seedMenuItems,
  type CateringMenuItem,
  cleanCateringForm,
  statusOf,
  type CateringAnswer,
  type CateringContact,
  type CateringForm,
  type CateringItem,
  type CateringStatus,
} from '@/utils/catering';

/**
 * Catering storage, shared with the website (livesite src/lib/server/catering.ts writes the same documents):
 *   cateringForm      one document _id 'main': the form customers fill in
 *   cateringRequests  one document per request
 *   cateringItems     the Catering Menu: the choices of the form's menu sections, with the team's prices (never shown to customers)
 */
export const FORM_COLLECTION = 'cateringForm';
export const REQUESTS_COLLECTION = 'cateringRequests';

export interface CateringRequestDoc {
  _id: ObjectId;
  requestNo: string;
  status: CateringStatus;
  source: 'website' | 'admin';
  contact: CateringContact;
  eventDate: string;
  answers: CateringAnswer[];
  items: CateringItem[];
  notes: string;
  teamEmail?: { sentAt?: Date; error?: string };
  customerEmail?: { sentAt?: Date; error?: string };
  /** the offline order made from this request in Create Offline Order (ORD-...) */
  orderId?: string;
  orderLinkedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string;
  updatedBy?: string;
}

/** what the admin screens get */
export function toCateringRequest(d: CateringRequestDoc) {
  return {
    id: String(d._id),
    requestNo: d.requestNo,
    status: statusOf(d.status),
    source: d.source,
    contact: d.contact,
    eventDate: d.eventDate ?? '',
    guests: answerByRole(d.answers ?? [], 'guests'),
    location: answerByRole(d.answers ?? [], 'location'),
    answers: d.answers ?? [],
    eventTime: answerByRole(d.answers ?? [], 'eventTime'),
    service: answerByRole(d.answers ?? [], 'service'),
    items: (d.items ?? []).map(({ name, quantity, unit, price, note }) => ({ name, quantity, unit, price: typeof price === 'number' ? price : null, note })),
    ...itemsTotal((d.items ?? []).map((i) => ({ quantity: i.quantity, price: typeof i.price === 'number' ? i.price : null }))),
    orderId: d.orderId ?? '',
    notes: d.notes ?? '',
    teamEmail: d.teamEmail ? { sentAt: d.teamEmail.sentAt ? new Date(d.teamEmail.sentAt).toISOString() : undefined, error: d.teamEmail.error } : undefined,
    customerEmail: d.customerEmail ? { sentAt: d.customerEmail.sentAt ? new Date(d.customerEmail.sentAt).toISOString() : undefined, error: d.customerEmail.error } : undefined,
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  };
}
export type CateringRequestView = ReturnType<typeof toCateringRequest>;

export async function loadSavedForm(): Promise<{ form: CateringForm; isDefault: boolean; updatedAt?: string }> {
  const col = await db.getDb().then((d) => d.collection<{ _id: string } & CateringForm & { updatedAt?: Date }>(FORM_COLLECTION));
  const saved = await col.findOne({ _id: 'main' });
  if (!saved) return { form: DEFAULT_CATERING_FORM, isDefault: true };
  const checked = cleanCateringForm(saved);
  return checked.ok ? { form: checked.form, isDefault: false, updatedAt: saved.updatedAt ? new Date(saved.updatedAt).toISOString() : undefined } : { form: DEFAULT_CATERING_FORM, isDefault: true };
}

/** A normal order number, ORD-{timestamp}{random}, the same as the customer site's generateOrderId. */
export const makeOrderNumber = () => `ORD-${Date.now()}${Math.floor(Math.random() * 1000)}`;

/**
 * Requests saved before catering used order numbers have a CAT-1234-5678 number: they get a normal ORD- number the first time the
 * list is opened (one update each, only while they still have the old number). Returns how many were changed.
 */
export async function renumberOldRequests(): Promise<number> {
  const col = await requestsCollection();
  const old = await col.find({ requestNo: { $regex: '^CAT-' } }, { projection: { _id: 1, requestNo: 1 } }).toArray();
  let changed = 0;
  for (const doc of old) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await col.updateOne({ _id: doc._id, requestNo: doc.requestNo }, { $set: { requestNo: makeOrderNumber(), oldRequestNo: doc.requestNo } });
        changed += r.modifiedCount;
        break;
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
  }
  return changed;
}

export async function requestsCollection() {
  const col = await db.getDb().then((d) => d.collection<CateringRequestDoc>(REQUESTS_COLLECTION));
  await col.createIndex({ requestNo: 1 }, { unique: true }).catch(() => undefined);
  return col;
}

// ---------- the Catering Menu ----------

export const MENU_COLLECTION = 'cateringItems';

export interface CateringMenuDoc {
  _id: ObjectId;
  name: string;
  questionId: string;
  mark: 'veg' | 'nonveg' | null;
  unit: string;
  price: number | null;
  available: boolean;
  sequence: number;
  seeded?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export async function menuCollection() {
  return db.getDb().then((d) => d.collection<CateringMenuDoc>(MENU_COLLECTION));
}

export const toMenuItem = (d: CateringMenuDoc): CateringMenuItem => ({
  id: String(d._id),
  name: d.name,
  questionId: d.questionId,
  mark: d.mark ?? null,
  unit: d.unit ?? '',
  price: typeof d.price === 'number' ? d.price : null,
  available: d.available !== false,
  sequence: Number(d.sequence ?? 0),
});

/**
 * The first time the menu is opened it is filled from the form's menu sections (their typed choices). It runs only while the
 * collection is empty; a marker document stops two admins filling it twice.
 */
export async function ensureMenuSeeded(): Promise<void> {
  const col = await menuCollection();
  if ((await col.estimatedDocumentCount()) > 0) return;
  const markers = await db.getDb().then((d) => d.collection<{ _id: string; at: Date }>(FORM_COLLECTION));
  try {
    await markers.insertOne({ _id: 'menu-seeded', at: new Date() });
  } catch {
    return; // someone else is filling it (or it was filled and then emptied on purpose)
  }
  const { form } = await loadSavedForm();
  const now = new Date();
  const docs = seedMenuItems(form).map((i) => ({ ...i, _id: new ObjectId(), seeded: true, createdAt: now, updatedAt: now }));
  if (docs.length) await col.insertMany(docs);
}

export async function loadMenu(): Promise<CateringMenuItem[]> {
  const col = await menuCollection();
  const docs = await col.find({}).sort({ questionId: 1, sequence: 1, name: 1 }).toArray();
  return docs.map(toMenuItem);
}
