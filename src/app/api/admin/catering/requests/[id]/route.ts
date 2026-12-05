import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { cleanCateringItems } from '@/utils/catering';
import { requestsCollection, toCateringRequest } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * One catering request. Admin only. What the customer sent is never changed here.
 *   GET                       -> the request (Create Offline Order fills itself from it)
 *   PATCH { items }           the final agreed items (free text, quantity, unit, price each, note)
 *   PATCH { orderId }         link the offline order made from it (must be an order entered in Create Offline Order)
 *   DELETE                    remove it (spam, a test)
 */
const idOf = (raw: string) => (ObjectId.isValid(raw) && String(new ObjectId(raw)) === raw ? new ObjectId(raw) : null);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const doc = await (await requestsCollection()).findOne({ _id });
    if (!doc) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    return NextResponse.json({ data: toCateringRequest(doc) });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/requests/[id]:', error);
    return NextResponse.json({ error: 'Failed to load' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const set: Record<string, unknown> = {};
    if ('items' in body) {
      const i = cleanCateringItems(body.items);
      if (!i.ok) return NextResponse.json({ error: i.error }, { status: 400 });
      set.items = i.items;
    }
    if ('orderId' in body) {
      const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
      if (!/^ORD-\d{6,24}$/.test(orderId)) return NextResponse.json({ error: 'Unknown order number' }, { status: 400 });
      const orders = await db.getDb().then((d) => d.collection('orders'));
      const order = await orders.findOne({ orderId }, { projection: { source: 1 } });
      if (!order || order.source !== 'admin') return NextResponse.json({ error: 'That order was not found in Create Offline Order' }, { status: 404 });
      set.orderId = orderId;
      set.orderLinkedAt = new Date();
    }
    if (Object.keys(set).length === 0) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    set.updatedAt = new Date();
    set.updatedBy = auth.userId;
    const col = await requestsCollection();
    const updated = await col.findOneAndUpdate({ _id }, { $set: set }, { returnDocument: 'after' });
    if (!updated) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    return NextResponse.json({ data: toCateringRequest(updated), message: 'Saved' });
  } catch (error) {
    console.error('Error in PATCH /api/admin/catering/requests/[id]:', error);
    return NextResponse.json({ error: 'Failed to save' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const col = await requestsCollection();
    const result = await col.deleteOne({ _id });
    if (result.deletedCount === 0) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    return NextResponse.json({ message: 'Request deleted' });
  } catch (error) {
    console.error('Error in DELETE /api/admin/catering/requests/[id]:', error);
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}
