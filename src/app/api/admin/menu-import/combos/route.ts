import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { db } from '@/lib/db';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { invalidateLivesiteHomeMenuCacheAndWait } from '@/lib/invalidateHomeMenuCache';
import { pacificToday } from '@/utils/abandonedCheckouts';
import { flattenComboItems, optionLabel, type ComboOption, type ComboSection } from '@/utils/comboPlacement';
import { dailyComboWeekday, isComboSlot, planComboChanges, planComboPlacements, type PlanDay, type SlotCombo, type SlotDish } from '@/utils/comboSlots';
import { kindState } from '@/utils/orderCutoff';

export const dynamic = 'force-dynamic';

const MAX_DAYS = 14;
const MAX_ITEMS_PER_DAY = 200;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Doc = Record<string, unknown> & { _id: ObjectId };

function readDays(raw: unknown): PlanDay[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_DAYS) return null;
  const days: PlanDay[] = [];
  for (const d of raw as Array<{ date?: unknown; itemIds?: unknown }>) {
    if (typeof d?.date !== 'string' || !DATE.test(d.date) || !Array.isArray(d.itemIds) || d.itemIds.length > MAX_ITEMS_PER_DAY) return null;
    if (!d.itemIds.every((id) => typeof id === 'string' && ObjectId.isValid(id))) return null;
    days.push({ date: d.date, itemIds: d.itemIds as string[] });
  }
  return days;
}

/**
 * For each daily combo: the days customers can still order it on (today on). A day counts only when Day-wise is switched on for
 * it, its Food Menu cutoff (or the admin's custom cutoff) has not passed, and the combo is actually on that day's menu. These are
 * the days whose customers would get the new dishes too, because a combo is one item per weekday, not per date.
 */
async function openDaysByCombo(combos: SlotCombo[], today: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const daily = combos.filter((c) => dailyComboWeekday(c.name) !== null);
  if (daily.length === 0) return out;
  const datesRes = await db.read<Doc>('availableDates', { date: { $gte: today }, dayWiseCategoryEnabled: true } as never);
  if (!datesRes.success) throw new Error('Could not read the delivery days');
  const now = new Date();
  const open = ((datesRes.data ?? []) as Doc[])
    .filter((d) => typeof d.date === 'string' && kindState(d.date as string, d as never, 'day-wise', now) === 'open')
    .map((d) => d.date as string);
  if (open.length === 0) return out;
  const mapRes = await db.read<Doc>(
    'categoryfoodmapping',
    { mappingType: 'DAY_WISE', day: { $in: open }, foodItemId: { $in: daily.filter((c) => ObjectId.isValid(c._id)).map((c) => new ObjectId(c._id)) } } as never,
    { projection: { foodItemId: 1, day: 1 } } as never,
  );
  if (!mapRes.success) throw new Error('Could not read the day menus');
  for (const m of (mapRes.data ?? []) as Doc[]) {
    const id = String(m.foodItemId);
    const list = out.get(id) ?? [];
    if (!list.includes(String(m.day))) list.push(String(m.day));
    out.set(id, list);
  }
  return out;
}

/**
 * POST /api/admin/menu-import/combos
 * { days: [{ date, itemIds }] }                                           -> the combo changes the import would make, and the combos
 *                                                                            that belong on each day's menu (nothing saved)
 * { days, apply: true, keys: string[], stamps: {comboId: iso} }            -> saves the ticked changes (keys) in one go
 *
 * Each item's comboSlot decides where it goes: on a day, the first veg curry replaces the curry of that weekday's Veg Combo (more
 * curries become extra choices), the same for the vegetable, and the first non-veg dish replaces the Non-Veg Combo's dish. When
 * saving, the plan is worked out again from the database; if a combo changed since the preview (stamps), nothing is saved (409).
 */
export async function POST(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { days?: unknown; openDates?: unknown; apply?: unknown; keys?: unknown; stamps?: unknown } | null;
    if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const days = readDays(body.days);
    if (!days) return NextResponse.json({ error: 'days must list up to 14 dates with their item ids' }, { status: 400 });

    const ids = [...new Set(days.flatMap((d) => d.itemIds))].map((id) => new ObjectId(id));
    const [dishRes, comboRes] = await Promise.all([
      ids.length ? db.read<Doc>('fooditems', { _id: { $in: ids } } as never) : Promise.resolve({ success: true, data: [] as Doc[] }),
      db.read<Doc>('fooditems', { itemType: 'combo' } as never),
    ]);
    if (!dishRes.success || !comboRes.success) throw new Error('Could not read the food items');
    const dishes = new Map<string, SlotDish>(((dishRes.data ?? []) as Doc[]).map((d) => [String(d._id), { ...d, _id: String(d._id) } as unknown as SlotDish]));
    const comboDocs = (comboRes.data ?? []) as Doc[];
    const combos = comboDocs.map((c) => ({ ...c, _id: String(c._id) })) as unknown as SlotCombo[];
    const stampOf = (id: string) => {
      const doc = comboDocs.find((c) => String(c._id) === id);
      const at = doc?.updatedAt;
      return at instanceof Date ? at.toISOString() : at ? String(at) : '';
    };
    const today = pacificToday();
    const openByCombo = await openDaysByCombo(combos, today);
    const plan = planComboChanges(days, dishes, combos, (comboId) => openByCombo.get(comboId) ?? [], today);

    if (body.apply !== true) {
      // names of every dish shown in the preview (the current choices too)
      const optionIds = [...new Set(plan.flatMap((c) => [...c.before, ...c.after].map((o) => String(o.item))))].filter((id) => ObjectId.isValid(id));
      const named = optionIds.length ? await db.read<Doc>('fooditems', { _id: { $in: optionIds.map((id) => new ObjectId(id)) } } as never, { projection: { name: 1 } } as never) : { success: true, data: [] as Doc[] };
      const names = new Map(((named.success && named.data ? named.data : []) as Doc[]).map((d) => [String(d._id), String(d.name ?? '')]));
      const label = (o: ComboOption) => ({ label: optionLabel(names.get(String(o.item)) ?? 'Unknown item', o.portion, o.quantity, o.price), isDefault: o.isDefault === true });
      const stamps: Record<string, string> = {};
      plan.forEach((c) => (stamps[c.comboId] = stampOf(c.comboId)));
      return NextResponse.json({
        data: {
          // the daily combos that go on each day's menu with it (tickable in the dialog)
          placements: planComboPlacements(days, dishes, combos),
          changes: plan.map((c) => ({ key: c.key, date: c.date, comboId: c.comboId, comboName: c.comboName, sectionTitle: c.sectionTitle, slot: c.slot, before: c.before.map(label), after: c.after.map(label), openEarlier: c.openEarlier ?? null })),
          stamps,
          // dishes on these days that have no combo slot yet (they stay out of the combos until one is set in Food Items)
          notSet: [...dishes.values()].filter((d) => d.itemType !== 'combo' && !isComboSlot(d.comboSlot)).map((d) => d.name).sort(),
        },
      });
    }

    const keys = Array.isArray(body.keys) ? (body.keys as unknown[]).filter((k): k is string => typeof k === 'string') : [];
    if (keys.length === 0) return NextResponse.json({ error: 'Tick at least one combo change' }, { status: 400 });
    const stamps = (body.stamps && typeof body.stamps === 'object' ? body.stamps : {}) as Record<string, unknown>;
    const chosen = plan.filter((c) => keys.includes(c.key));
    if (chosen.length !== new Set(keys).size) {
      return NextResponse.json({ error: 'The combos changed since you read the menu. Press Back and Read menu again.' }, { status: 409 });
    }
    for (const c of chosen) {
      if (typeof stamps[c.comboId] === 'string' && stamps[c.comboId] !== stampOf(c.comboId)) {
        return NextResponse.json({ error: `${c.comboName} was changed since you read the menu. Press Back and Read menu again.` }, { status: 409 });
      }
    }
    const byCombo = new Map<string, typeof chosen>();
    chosen.forEach((c) => byCombo.set(c.comboId, [...(byCombo.get(c.comboId) ?? []), c]));
    const results: Array<{ comboId: string; name: string; ok: boolean }> = [];
    for (const [comboId, list] of byCombo) {
      const combo = combos.find((c) => c._id === comboId)!;
      const sections: ComboSection[] = (combo.sections ?? []).slice();
      list.forEach((c) => (sections[c.sectionIndex] = { ...sections[c.sectionIndex], selectedItems: c.after }));
      const comboItems = flattenComboItems(sections).map((o) => ({ ...o, item: ObjectId.isValid(o.item) ? new ObjectId(o.item) : o.item }));
      const r = await db.updateOne<Record<string, unknown>>('fooditems', { _id: new ObjectId(comboId) }, { $set: { sections, comboItems, updatedAt: new Date() } });
      results.push({ comboId, name: combo.name, ok: r.success && (r.matchedCount ?? 0) > 0 });
    }
    const livesiteNotified = await invalidateLivesiteHomeMenuCacheAndWait();
    const failed = results.filter((r) => !r.ok);
    return NextResponse.json(
      { data: { saved: chosen.length, combos: results, livesiteNotified }, ...(failed.length ? { error: `Could not save: ${failed.map((f) => f.name).join(', ')}` } : {}) },
      { status: failed.length ? 500 : 200 },
    );
  } catch (error) {
    console.error('Error in POST /api/admin/menu-import/combos:', error);
    return NextResponse.json({ error: 'Could not work out the combo changes' }, { status: 500 });
  }
}
