import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { FORM_COLLECTION } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * Catering settings (admin only), stored next to the form (collection cateringForm, document _id 'settings').
 *   GET                         -> { defaultItem: { id, name, price, isDefault } | null }: the chosen item, or else the food item
 *                                  named Party Combo (isDefault true = nothing chosen, Party Combo used)
 *   GET ?search=text            -> { items: [{ id, name, price }] }  food items whose name matches (for the picker)
 *   PUT { defaultItemId | null } the item a catering offline order starts with (priced at the agreed total)
 */
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function foodItems() {
  return db.getDb().then((d) => d.collection<{ _id: ObjectId; name?: string; price?: number }>('fooditems'));
}

async function settings() {
  return db.getDb().then((d) => d.collection<{ _id: string; defaultItemId?: string | null; updatedAt?: Date; updatedBy?: string }>(FORM_COLLECTION));
}

export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const search = new URL(request.url).searchParams.get('search');
    const items = await foodItems();
    if (search !== null) {
      const text = search.trim().slice(0, 60);
      const found = await items
        .find(text ? { name: { $regex: escapeRegex(text), $options: 'i' } } : {}, { projection: { name: 1, price: 1 } })
        .sort({ name: 1 })
        .limit(20)
        .toArray();
      return NextResponse.json({ data: { items: found.map((f) => ({ id: String(f._id), name: String(f.name ?? ''), price: Number(f.price ?? 0) })) } });
    }
    const doc = await (await settings()).findOne({ _id: 'settings' });
    const id = doc?.defaultItemId;
    const chosen = id && ObjectId.isValid(id) ? await items.findOne({ _id: new ObjectId(id) }, { projection: { name: 1, price: 1 } }) : null;
    // nothing chosen (or the chosen item was deleted): the food item named Party Combo
    const item = chosen ?? (await items.findOne({ name: { $regex: '^\\s*party combo\\s*$', $options: 'i' } }, { projection: { name: 1, price: 1 } }));
    return NextResponse.json({ data: { defaultItem: item ? { id: String(item._id), name: String(item.name ?? ''), price: Number(item.price ?? 0), isDefault: !chosen } : null } });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/settings:', error);
    return NextResponse.json({ error: 'Failed to load' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { defaultItemId?: unknown } | null;
    if (!body || !('defaultItemId' in body)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const raw = body.defaultItemId;
    let name = '';
    if (raw !== null) {
      if (typeof raw !== 'string' || !ObjectId.isValid(raw) || String(new ObjectId(raw)) !== raw) return NextResponse.json({ error: 'Unknown food item' }, { status: 404 });
      const item = await (await foodItems()).findOne({ _id: new ObjectId(raw) }, { projection: { name: 1 } });
      if (!item) return NextResponse.json({ error: 'Unknown food item' }, { status: 404 });
      name = String(item.name ?? '');
    }
    await (await settings()).updateOne({ _id: 'settings' }, { $set: { defaultItemId: raw as string | null, updatedAt: new Date(), updatedBy: auth.userId } }, { upsert: true });
    return NextResponse.json({ data: { defaultItem: raw ? { id: raw, name } : null }, message: 'Saved' });
  } catch (error) {
    console.error('Error in PUT /api/admin/catering/settings:', error);
    return NextResponse.json({ error: 'Failed to save' }, { status: 500 });
  }
}
