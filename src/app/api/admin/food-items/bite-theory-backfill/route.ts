import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { biteTheoryCategoryIds } from '@/utils/biteTheory';

/**
 * POST /api/admin/food-items/bite-theory-backfill   body: { dryRun?: boolean }   (dry run unless dryRun is false)
 *
 * Marks every food item placed in the Bite Theory Specials category (or a category under it) as a Bite Theory item.
 * Only items that have no Bite Theory value yet are changed: an item someone set to No stays No. Safe to run again.
 * Answers with the counts and the item names (menu data only).
 */
export async function POST(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  let dryRun = true;
  try {
    const body = await request.json();
    if (body && body.dryRun === false) dryRun = false;
  } catch {
    // no body: a dry run
  }

  try {
    const cats = await db.read<{ _id: ObjectId; name?: string; parentCategoryId?: unknown }>('foodcategories', {}, { projection: { name: 1, parentCategoryId: 1 } });
    if (!cats.success) throw new Error(cats.error || 'Could not read categories');
    const catIds = biteTheoryCategoryIds(cats.data ?? []);
    if (catIds.length === 0) return NextResponse.json({ error: 'No Bite Theory Specials category was found' }, { status: 404 });

    const idValues = catIds.flatMap((id) => (ObjectId.isValid(id) ? [new ObjectId(id), id] : [id]));
    const maps = await db.read<{ foodItemId: unknown }>('categoryfoodmapping', { categoryId: { $in: idValues } } as never, { projection: { foodItemId: 1 } });
    if (!maps.success) throw new Error(maps.error || 'Could not read the category items');
    const foodIds = [...new Set((maps.data ?? []).map((m) => String(m.foodItemId)).filter((id) => ObjectId.isValid(id)))].map((id) => new ObjectId(id));

    const items = await db.read<{ _id: ObjectId; name?: string; biteTheory?: boolean }>('fooditems', { _id: { $in: foodIds } } as never, { projection: { name: 1, biteTheory: 1 } });
    if (!items.success) throw new Error(items.error || 'Could not read the food items');
    const all = items.data ?? [];
    const toMark = all.filter((i) => typeof i.biteTheory !== 'boolean');
    const keptNo = all.filter((i) => i.biteTheory === false);

    let modified = 0;
    if (!dryRun && toMark.length) {
      const result = await db.update('fooditems', { _id: { $in: toMark.map((i) => i._id) }, biteTheory: { $exists: false } } as never, { $set: { biteTheory: true, updatedAt: new Date() } });
      if (!result.success) throw new Error(result.error || 'Could not mark the items');
      modified = result.modifiedCount ?? 0;
    }

    return NextResponse.json({
      data: {
        dryRun,
        categories: catIds.length,
        itemsInCategories: all.length,
        alreadyYes: all.filter((i) => i.biteTheory === true).length,
        keptNo: keptNo.length,
        toMark: toMark.length,
        modified,
        names: toMark.map((i) => i.name ?? String(i._id)).sort((a, b) => a.localeCompare(b)),
      },
    });
  } catch (error) {
    console.error('Error in POST /api/admin/food-items/bite-theory-backfill:', error);
    return NextResponse.json({ error: 'Could not mark the Bite Theory items. Please try again.' }, { status: 500 });
  }
}
