import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { NAME_MAX, UNIT_MAX, cleanName, parseOptionalPrice, parsePrice } from '@/utils/purchasePlanner';

export const dynamic = 'force-dynamic';

/**
 * Purchase Planner: prices of what the team buys, per vendor. Admin only; customers never see this collection.
 *
 *   GET              -> every price entry, newest first
 *   POST   { item, vendor, price, unit?, casePrice?, caseSize? }  add a price (the date is recorded by the server)
 *   PUT    ?id= { same fields }  correct an entry (its date stays)
 *   DELETE ?id=      remove one entry (a typo)
 */

const COLLECTION = 'purchasePrices';
const NAME_MIN = 2;
const LIST_CAP = 20000;

interface PurchasePriceDoc {
  _id: ObjectId;
  item: string;
  vendor: string;
  price: number;
  recordedAt: Date;
  recordedBy?: string;
  unit?: string;
  casePrice?: number;
  caseSize?: string;
}

interface PriceBody {
  item?: unknown;
  vendor?: unknown;
  price?: unknown;
  unit?: unknown;
  casePrice?: unknown;
  caseSize?: unknown;
}

/** The checked fields of a body, or the message to answer with. */
function readBody(body: PriceBody): { error: string } | { item: string; vendor: string; price: number; unit: string; casePrice: number | null; caseSize: string } {
  const item = cleanName(body.item);
  const vendor = cleanName(body.vendor);
  if (item.length < NAME_MIN || item.length > NAME_MAX) return { error: `The item needs ${NAME_MIN} to ${NAME_MAX} characters.` };
  if (vendor.length < NAME_MIN || vendor.length > NAME_MAX) return { error: `The vendor needs ${NAME_MIN} to ${NAME_MAX} characters.` };
  const price = parsePrice(body.price);
  if (price === null) return { error: 'Enter a price above $0 (up to 2 decimals).' };
  const unit = cleanName(body.unit);
  const caseSize = cleanName(body.caseSize);
  if (unit.length > UNIT_MAX || caseSize.length > UNIT_MAX) return { error: `The unit and case size can have up to ${UNIT_MAX} characters.` };
  const casePrice = parseOptionalPrice(body.casePrice);
  if (casePrice === undefined) return { error: 'Enter a case price above $0 (up to 2 decimals), or leave it empty.' };
  return { item, vendor, price, unit, casePrice, caseSize };
}

const toEntry = (d: PurchasePriceDoc) => ({
  id: String(d._id),
  item: cleanName(d.item),
  vendor: cleanName(d.vendor),
  price: Number(d.price),
  recordedAt: new Date(d.recordedAt).toISOString(),
  ...(d.unit ? { unit: cleanName(d.unit) } : {}),
  ...(d.casePrice ? { casePrice: Number(d.casePrice) } : {}),
  ...(d.caseSize ? { caseSize: cleanName(d.caseSize) } : {}),
});

export async function GET(request: NextRequest) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
    const all = await db.read<PurchasePriceDoc>(COLLECTION, {} as never, { sort: { recordedAt: -1 }, limit: LIST_CAP } as never);
    if (!all.success) return NextResponse.json({ error: 'Failed to load the prices' }, { status: 500 });
    return NextResponse.json({ data: (all.data ?? []).map(toEntry) });
  } catch (error) {
    console.error('Error in GET /api/admin/purchase-planner:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
    const body = (await request.json().catch(() => null)) as PriceBody | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const checked = readBody(body);
    if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
    const { item, vendor, price, unit, casePrice, caseSize } = checked;
    const recordedAt = new Date();
    const created = await db.create<PurchasePriceDoc>(COLLECTION, { item, vendor, price, recordedAt, recordedBy: auth.userId, ...(unit ? { unit } : {}), ...(casePrice ? { casePrice } : {}), ...(caseSize ? { caseSize } : {}) } as never);
    if (!created.success) return NextResponse.json({ error: 'Failed to save the price' }, { status: 500 });
    return NextResponse.json({ data: { id: created.id, item, vendor, price, recordedAt: recordedAt.toISOString(), ...(unit ? { unit } : {}), ...(casePrice ? { casePrice } : {}), ...(caseSize ? { caseSize } : {}) }, message: 'Price saved' }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/admin/purchase-planner:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!ObjectId.isValid(id) || String(new ObjectId(id)) !== id) return NextResponse.json({ error: 'Unknown price entry' }, { status: 404 });
    const body = (await request.json().catch(() => null)) as PriceBody | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const checked = readBody(body);
    if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
    const { item, vendor, price, unit, casePrice, caseSize } = checked;
    const existing = await db.readOne<PurchasePriceDoc>(COLLECTION, { _id: new ObjectId(id) } as never);
    if (!existing.success) return NextResponse.json({ error: 'Failed to load the entry' }, { status: 500 });
    if (!existing.data) return NextResponse.json({ error: 'Unknown price entry' }, { status: 404 });
    // the date stays; empty optional fields are removed
    const $set: Record<string, unknown> = { item, vendor, price, updatedAt: new Date(), updatedBy: auth.userId };
    const $unset: Record<string, ''> = {};
    if (unit) $set.unit = unit; else $unset.unit = '';
    if (casePrice) $set.casePrice = casePrice; else $unset.casePrice = '';
    if (caseSize) $set.caseSize = caseSize; else $unset.caseSize = '';
    const result = await db.updateOne<PurchasePriceDoc>(COLLECTION, { _id: new ObjectId(id) } as never, { $set, ...(Object.keys($unset).length ? { $unset } : {}) } as never);
    if (!result.success) return NextResponse.json({ error: 'Failed to save the change' }, { status: 500 });
    return NextResponse.json({ data: toEntry({ ...existing.data, item, vendor, price, unit, casePrice: casePrice ?? undefined, caseSize } as PurchasePriceDoc), message: 'Price updated' });
  } catch (error) {
    console.error('Error in PUT /api/admin/purchase-planner:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = verifyAdminRequest(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!ObjectId.isValid(id) || String(new ObjectId(id)) !== id) return NextResponse.json({ error: 'Unknown price entry' }, { status: 404 });
    const result = await db.deleteOne<PurchasePriceDoc>(COLLECTION, { _id: new ObjectId(id) } as never);
    if (!result.success) return NextResponse.json({ error: 'Failed to delete the price' }, { status: 500 });
    if (!result.deletedCount) return NextResponse.json({ error: 'Unknown price entry' }, { status: 404 });
    return NextResponse.json({ message: 'Price deleted' });
  } catch (error) {
    console.error('Error in DELETE /api/admin/purchase-planner:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
