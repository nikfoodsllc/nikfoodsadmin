import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { applySoftEdit, canSoftEdit, type EditLine } from '@/utils/orderItemEdit';

export const dynamic = 'force-dynamic';

interface EditOrder {
  orderId: string;
  status?: string;
  updatedAt?: Date | string;
  items: Array<{ items: EditLine[] }>;
}

async function adminName(id: string): Promise<string | undefined> {
  if (!ObjectId.isValid(id)) return undefined;
  const found = await db.readOne<{ name?: string; email?: string }>('users', { _id: new ObjectId(id) } as never);
  return found.success ? found.data?.name || found.data?.email || undefined : undefined;
}

/**
 * POST /api/admin/orders/{orderId}/item-edit { line, item, spiceLevel?, comboSelections? }
 * A soft change to one item of an open order: its spice level, or a combo's picks / spice levels at the same price.
 * Price, quantity, size and eco container never change here. The line keeps a record of the change in softEdits.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  const orderId = decodeURIComponent((await params).orderId);
  if (!/^[A-Za-z0-9-]{4,60}$/.test(orderId)) return NextResponse.json({ success: false, error: 'No order with that number' }, { status: 404 });
  let body: { line?: unknown; item?: unknown; spiceLevel?: unknown; comboSelections?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request.' }, { status: 400 });
  }
  const found = await db.readOne<EditOrder>('orders', { orderId } as never);
  const order = found.success ? found.data : null;
  if (!order) return NextResponse.json({ success: false, error: 'No order with that number' }, { status: 404 });
  if (!canSoftEdit(order.status)) return NextResponse.json({ success: false, error: 'Items cannot be changed on a delivered or cancelled order.' }, { status: 409 });

  const line = Number(body.line);
  const item = Number(body.item);
  const target = Number.isInteger(line) && Number.isInteger(item) ? order.items[line]?.items?.[item] : undefined;
  if (!target) return NextResponse.json({ success: false, error: 'That item is not on this order.' }, { status: 400 });

  const result = applySoftEdit(target, { spiceLevel: body.spiceLevel, comboSelections: body.comboSelections }, { id: auth.userId, name: await adminName(auth.userId) });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: 400 });

  // only write when nobody changed the order since it was read
  const unchanged = order.updatedAt ? { updatedAt: order.updatedAt } : { updatedAt: { $exists: false } };
  const write = await db.updateOne(
    'orders',
    { orderId, ...unchanged } as never,
    { $set: { [`items.${line}.items.${item}`]: result.line, updatedAt: new Date() } } as never,
  );
  if (!write.success) return NextResponse.json({ success: false, error: 'Could not save. Please try again.' }, { status: 500 });
  if (!write.matchedCount) return NextResponse.json({ success: false, error: 'The order changed while you were editing. Close it, open it again and retry.' }, { status: 409 });
  return NextResponse.json({ success: true, data: { changes: result.changes } });
}
