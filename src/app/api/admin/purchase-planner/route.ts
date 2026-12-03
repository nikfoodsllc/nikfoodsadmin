import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { NAME_MAX, cleanName, parsePrice } from '@/utils/purchasePlanner';

export const dynamic = 'force-dynamic';

/**
 * Purchase Planner: prices of what the team buys, per vendor. Admin only; customers never see this collection.
 *
 *   GET              -> every price entry, newest first
 *   POST   { item, vendor, price }  add a price (the date is recorded by the server)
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
}

const toEntry = (d: PurchasePriceDoc) => ({
  id: String(d._id),
  item: cleanName(d.item),
  vendor: cleanName(d.vendor),
  price: Number(d.price),
  recordedAt: new Date(d.recordedAt).toISOString(),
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
    const body = (await request.json().catch(() => null)) as { item?: unknown; vendor?: unknown; price?: unknown } | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const item = cleanName(body.item);
    const vendor = cleanName(body.vendor);
    if (item.length < NAME_MIN || item.length > NAME_MAX) return NextResponse.json({ error: `The item needs ${NAME_MIN} to ${NAME_MAX} characters.` }, { status: 400 });
    if (vendor.length < NAME_MIN || vendor.length > NAME_MAX) return NextResponse.json({ error: `The vendor needs ${NAME_MIN} to ${NAME_MAX} characters.` }, { status: 400 });
    const price = parsePrice(body.price);
    if (price === null) return NextResponse.json({ error: 'Enter a price above $0 (up to 2 decimals).' }, { status: 400 });
    const recordedAt = new Date();
    const created = await db.create<PurchasePriceDoc>(COLLECTION, { item, vendor, price, recordedAt, recordedBy: auth.userId } as never);
    if (!created.success) return NextResponse.json({ error: 'Failed to save the price' }, { status: 500 });
    return NextResponse.json({ data: { id: created.id, item, vendor, price, recordedAt: recordedAt.toISOString() }, message: 'Price saved' }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/admin/purchase-planner:', error);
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
