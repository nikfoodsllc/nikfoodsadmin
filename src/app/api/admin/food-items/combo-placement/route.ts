import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { jwtHandler } from '@/lib/jwt';
import { db } from '@/lib/db';
import { invalidateLivesiteHomeMenuCacheAndWait } from '@/lib/invalidateHomeMenuCache';
import {
  cleanQuantity,
  flattenComboItems,
  guessSection,
  optionFor,
  optionLabel,
  placeInSection,
  sizesOf,
  type ComboSection,
  type DishInfo,
  type PlacementMode,
} from '@/utils/comboPlacement';

export const dynamic = 'force-dynamic';

const MAX_COMBOS = 40;

function verifyAuth(request: NextRequest) {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return { success: false as const, error: 'Missing or invalid authorization header' };
  const result = jwtHandler.verifyToken(header.substring(7));
  if (!result.success || !result.payload) return { success: false as const, error: result.error || 'Invalid token' };
  if (result.payload.role !== 'admin') return { success: false as const, error: 'Unauthorized: Admin access required' };
  return { success: true as const };
}

type FoodDoc = { _id: ObjectId; name?: string; itemType?: string; portions?: string[]; veg?: boolean; available?: boolean; sections?: ComboSection[] };

async function readDish(id: string): Promise<FoodDoc | null> {
  if (!ObjectId.isValid(id)) return null;
  const r = await db.readOne<Record<string, unknown>>('fooditems', { _id: new ObjectId(id) });
  return r.success && r.data ? (r.data as unknown as FoodDoc) : null;
}

function dishInfo(doc: FoodDoc): DishInfo {
  return { _id: String(doc._id), name: String(doc.name ?? ''), itemType: (doc.itemType as DishInfo['itemType']) ?? 'simple', portions: doc.portions, veg: doc.veg };
}

async function readCombos(): Promise<FoodDoc[]> {
  const r = await db.read<Record<string, unknown>>('fooditems', { itemType: 'combo' });
  return (r.success && r.data ? r.data : []) as unknown as FoodDoc[];
}

/**
 * GET /api/admin/food-items/combo-placement?itemId=<dish id>
 * The dish, its sizes, and every combo with its sections (current choices as text) and the section the dish would most likely go in.
 */
export async function GET(request: NextRequest) {
  const auth = verifyAuth(request);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const itemId = new URL(request.url).searchParams.get('itemId') ?? '';
    const dish = await readDish(itemId);
    if (!dish) return NextResponse.json({ error: 'Food item not found' }, { status: 404 });
    if (dish.itemType === 'combo') return NextResponse.json({ error: 'A combo cannot be added to another combo' }, { status: 400 });
    const combos = await readCombos();
    const ids = new Set<string>();
    combos.forEach((c) => (c.sections ?? []).forEach((s) => (s.selectedItems ?? []).forEach((o) => ids.add(String(o.item)))));
    const valid = [...ids].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
    const named = valid.length ? await db.read<Record<string, unknown>>('fooditems', { _id: { $in: valid } }) : { success: true, data: [] };
    const names = new Map(((named.success && named.data ? named.data : []) as unknown as FoodDoc[]).map((d) => [String(d._id), String(d.name ?? '')]));
    const info = dishInfo(dish);
    const data = combos
      .map((c) => ({
        _id: String(c._id),
        name: String(c.name ?? ''),
        available: c.available !== false,
        veg: c.veg === true,
        sections: (c.sections ?? []).map((s) => ({
          title: String(s.title ?? ''),
          maxSelection: s.maxSelection ?? null,
          options: (s.selectedItems ?? []).map((o) => ({
            label: optionLabel(names.get(String(o.item)) ?? 'Unknown item', o.portion, o.quantity),
            isDefault: o.isDefault === true,
            isThisDish: String(o.item) === info._id,
          })),
        })),
        guess: guessSection(c.sections ?? [], info.name),
      }))
      // available first, then the combos that match the dish (a veg dish lists the veg combos first), then by name
      .sort((a, b) => Number(b.available) - Number(a.available) || Number(b.veg === info.veg) - Number(a.veg === info.veg) || a.name.localeCompare(b.name));
    return NextResponse.json({ data: { dish: { ...info, sizes: sizesOf(info) }, combos: data } });
  } catch (error) {
    console.error('Error in GET /api/admin/food-items/combo-placement:', error);
    return NextResponse.json({ error: 'Could not load the combos' }, { status: 500 });
  }
}

interface PlacementIn {
  comboId?: unknown;
  sectionIndex?: unknown;
  sectionTitle?: unknown;
  mode?: unknown;
}

/**
 * POST /api/admin/food-items/combo-placement
 * { itemId, portion, quantity, placements: [{ comboId, sectionIndex, sectionTitle, mode: 'replace' | 'add' }] }
 * Everything is checked first (dish, size, every combo and section); nothing is written unless all of it is valid.
 * sectionTitle must still match, so a combo edited in another tab since the dialog opened is refused instead of changing the wrong section.
 */
export async function POST(request: NextRequest) {
  const auth = verifyAuth(request);
  if (!auth.success) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { itemId?: unknown; portion?: unknown; quantity?: unknown; placements?: PlacementIn[] } | null;
    if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const dish = await readDish(String(body.itemId ?? ''));
    if (!dish) return NextResponse.json({ error: 'Food item not found' }, { status: 404 });
    if (dish.itemType === 'combo') return NextResponse.json({ error: 'A combo cannot be added to another combo' }, { status: 400 });
    const info = dishInfo(dish);
    const portion = String(body.portion ?? '');
    if (!sizesOf(info).includes(portion)) return NextResponse.json({ error: `Pick a size of ${info.name}` }, { status: 400 });
    const quantity = cleanQuantity(body.quantity);
    const placements = Array.isArray(body.placements) ? body.placements : [];
    if (placements.length === 0) return NextResponse.json({ error: 'Pick at least one combo' }, { status: 400 });
    if (placements.length > MAX_COMBOS) return NextResponse.json({ error: `At most ${MAX_COMBOS} combos at a time` }, { status: 400 });

    const seen = new Set<string>();
    const plans: Array<{ combo: FoodDoc; sections: ComboSection[]; sectionTitle: string; mode: PlacementMode }> = [];
    for (const p of placements) {
      const comboId = String(p.comboId ?? '');
      const mode = p.mode === 'add' ? 'add' : p.mode === 'replace' ? 'replace' : null;
      if (!mode) return NextResponse.json({ error: 'Choose Replace or Add for every combo' }, { status: 400 });
      if (seen.has(comboId)) return NextResponse.json({ error: 'The same combo was picked twice' }, { status: 400 });
      seen.add(comboId);
      const combo = await readDish(comboId);
      if (!combo || combo.itemType !== 'combo') return NextResponse.json({ error: 'A picked combo no longer exists' }, { status: 404 });
      const sections = combo.sections ?? [];
      const index = Number(p.sectionIndex);
      if (!Number.isInteger(index) || index < 0 || index >= sections.length) {
        return NextResponse.json({ error: `${combo.name}: that section no longer exists. Reopen the window and try again.` }, { status: 409 });
      }
      const title = String(sections[index].title ?? '');
      if (typeof p.sectionTitle === 'string' && p.sectionTitle !== title) {
        return NextResponse.json({ error: `${combo.name} was changed since you opened this window. Reopen it and try again.` }, { status: 409 });
      }
      const next = sections.slice();
      next[index] = placeInSection(sections[index], optionFor(info, portion, quantity), mode);
      plans.push({ combo, sections: next, sectionTitle: title, mode });
    }

    const results: Array<{ comboId: string; name: string; section: string; mode: PlacementMode; ok: boolean }> = [];
    for (const plan of plans) {
      const comboItems = flattenComboItems(plan.sections).map((o) => ({ ...o, item: ObjectId.isValid(o.item) ? new ObjectId(o.item) : o.item }));
      const r = await db.updateOne<Record<string, unknown>>(
        'fooditems',
        { _id: plan.combo._id },
        { $set: { sections: plan.sections, comboItems, updatedAt: new Date() } },
      );
      results.push({ comboId: String(plan.combo._id), name: String(plan.combo.name ?? ''), section: plan.sectionTitle, mode: plan.mode, ok: r.success && (r.matchedCount ?? 0) > 0 });
    }
    const livesiteNotified = await invalidateLivesiteHomeMenuCacheAndWait();
    const failed = results.filter((r) => !r.ok);
    return NextResponse.json(
      { data: { results, livesiteNotified }, ...(failed.length ? { error: `Could not save: ${failed.map((f) => f.name).join(', ')}` } : {}) },
      { status: failed.length ? 500 : 200 },
    );
  } catch (error) {
    console.error('Error in POST /api/admin/food-items/combo-placement:', error);
    return NextResponse.json({ error: 'Could not update the combos' }, { status: 500 });
  }
}
