import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import {
  DEFAULT_CATERING_FORM,
  answerByRole,
  itemsTotal,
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

export async function requestsCollection() {
  const col = await db.getDb().then((d) => d.collection<CateringRequestDoc>(REQUESTS_COLLECTION));
  await col.createIndex({ requestNo: 1 }, { unique: true }).catch(() => undefined);
  return col;
}

