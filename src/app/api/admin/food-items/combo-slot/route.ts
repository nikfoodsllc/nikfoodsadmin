import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { isComboSlot, suggestSlot, type SlotCombo, type SlotDish } from '@/utils/comboSlots';

const MAX_BULK_ITEMS = 1000; // not exported: a Next.js route file may only export HTTP handlers

/**
 * PATCH /api/admin/food-items/combo-slot
 * Body: { ids: string[], comboSlot: 'veg_curry' | 'vegetable' | 'nonveg' | 'none' | null | 'suggested' }
 *
 * Sets which part of a day's combo the items fill when the week's menu is imported (null = back to not set).
 * 'suggested' gives each item its own suggestion (the combo section it already sits in, else a guess from its name).
 * Combos themselves are skipped. Only comboSlot (and updatedAt) is touched; customers never see this field.
 */
export async function PATCH(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { ids?: unknown; comboSlot?: unknown } | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const { ids, comboSlot } = body;
    if (comboSlot !== null && comboSlot !== 'suggested' && !isComboSlot(comboSlot)) {
      return NextResponse.json({ error: 'comboSlot must be veg_curry, vegetable, nonveg, none, suggested or null' }, { status: 400 });
    }
    if (!Array.isArray(ids) || ids.length === 0) return NextResponse.json({ error: 'ids must be a non-empty list of food item ids' }, { status: 400 });
    if (ids.length > MAX_BULK_ITEMS) return NextResponse.json({ error: `At most ${MAX_BULK_ITEMS} items can be changed at once` }, { status: 400 });
    if (!ids.every((id) => typeof id === 'string' && ObjectId.isValid(id) && String(new ObjectId(id)) === id)) {
      return NextResponse.json({ error: 'ids must be valid food item ids' }, { status: 400 });
    }
    const objectIds = [...new Set(ids as string[])].map((id) => new ObjectId(id));
    const scope = { _id: { $in: objectIds }, itemType: { $ne: 'combo' } };

    if (comboSlot === 'suggested') {
      const [itemsRes, combosRes] = await Promise.all([
        db.read<Record<string, unknown>>('fooditems', scope as never),
        db.read<Record<string, unknown>>('fooditems', { itemType: 'combo' } as never),
      ]);
      if (!itemsRes.success || !combosRes.success) throw new Error('Could not read the food items');
      const combos = ((combosRes.data ?? []) as Array<Record<string, unknown>>).map((c) => ({ ...c, _id: String(c._id) })) as unknown as SlotCombo[];
      const counts: Record<string, number> = {};
      let modified = 0;
      for (const raw of (itemsRes.data ?? []) as Array<Record<string, unknown>>) {
        const dish = { ...raw, _id: String(raw._id) } as unknown as SlotDish;
        const slot = suggestSlot(dish, combos);
        counts[slot] = (counts[slot] ?? 0) + 1;
        const r = await db.updateOne('fooditems', { _id: raw._id } as never, { $set: { comboSlot: slot, updatedAt: new Date() } } as never);
        modified += r.modifiedCount ?? 0;
      }
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      return NextResponse.json({ data: { requested: objectIds.length, modified, skippedCombos: objectIds.length - total, counts, comboSlot } });
    }

    const result = await db.update(
      'fooditems',
      scope as never,
      comboSlot === null ? { $unset: { comboSlot: '' }, $set: { updatedAt: new Date() } } : { $set: { comboSlot, updatedAt: new Date() } },
    );
    if (!result.success) throw new Error(result.error || 'Failed to update food items');
    const combos = await db.read<{ _id: ObjectId }>('fooditems', { _id: { $in: objectIds }, itemType: 'combo' } as never, { projection: { _id: 1 } } as never);
    const skippedCombos = combos.success ? combos.data?.length ?? 0 : 0;
    return NextResponse.json({ data: { requested: objectIds.length, modified: result.modifiedCount ?? 0, skippedCombos, comboSlot } });
  } catch (error) {
    console.error('Error in PATCH /api/admin/food-items/combo-slot:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
  }
}
