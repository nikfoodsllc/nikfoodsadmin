/**
 * Soft changes to an item of an order: changes an admin may make in Orders > order details because they do not change what the
 * customer pays.
 *  - the item's spice level (or a combo's spice level for the whole combo)
 *  - a combo's spice levels per section / per picked part
 *  - which parts are picked in a combo section, when the swap keeps the same price
 * Quantity, size, eco container, adding or removing items stay locked (hard changes: they change the price).
 *
 * The change is written onto the order line itself, so the kitchen dashboard, kitchen report, stickers, emails resent later and
 * the customer's own order page all show it. Each change is recorded on the line in `softEdits` (business only: the customer site
 * removes it before an order leaves the server).
 */
import {
  comboNeedsOverallSpice,
  getOptionSpice,
  getSectionSpice,
  isComboSpiceKey,
  isPerItemSpice,
  optionSpiceLevels,
  optionsMissingSpice,
  ownSpiceSections,
  pruneComboSpice,
  sectionsMissingSpice,
  type SpiceFood,
} from '@/utils/comboSpice';

/** Orders whose items can still be changed: not delivered, not cancelled (same rule as the item notes). */
export const SOFT_EDIT_STATUSES = ['pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery'];
export const canSoftEdit = (status: string | undefined) => SOFT_EDIT_STATUSES.includes(String(status));

export interface EditOption {
  _id: string;
  item?: { _id?: string; name?: string; hasSpiceLevel?: boolean | null; spiceLevel?: string[] | null } | null;
  portion?: string;
  price?: number;
}
export interface EditSection {
  _id: string;
  title?: string;
  takesSpice?: boolean;
  ownSpice?: boolean;
  selectedItems: EditOption[];
}
export interface EditLine {
  food: Omit<SpiceFood, 'sections'> & { name?: string; hasCombo?: boolean; sections?: EditSection[] | null };
  spiceLevel?: string;
  comboSelections?: Record<string, string[]>;
  softEdits?: SoftEdit[];
}
export interface SoftChange {
  label: string;
  from: string;
  to: string;
}
export interface SoftEdit {
  at: Date | string;
  by: { id: string; name?: string };
  changes: SoftChange[];
}

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const levelsOf = (list: unknown): string[] => (Array.isArray(list) ? list.filter((l): l is string => typeof l === 'string' && l.trim() !== '').map((l) => l.trim()) : []);
const isCombo = (line: EditLine) => Boolean(line.food.hasCombo || (line.food.sections?.length ?? 0) > 0);
const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);

/** The spice levels the line's own spice level can take; empty when it has none (e.g. sweets, or a combo picked per part). */
export function lineSpiceLevels(line: EditLine): string[] {
  const levels = levelsOf(line.food.spiceLevel);
  if (!line.food.hasSpiceLevel || levels.length === 0) return [];
  if (isCombo(line) && !comboNeedsOverallSpice(line.food)) return [];
  return levels;
}

/** Options a section's pick can be swapped to: every option of the section with the same price as the one it replaces. */
export function swapChoices(section: EditSection, currentOptionId: string): EditOption[] {
  const current = section.selectedItems.find((o) => o._id === currentOptionId);
  if (!current) return [];
  return section.selectedItems.filter((o) => cents(o.price) === cents(current.price));
}

export interface EditableParts {
  spiceLevels: string[];
  /** combo sections that have picks (swappable), with their picks */
  sections: Array<{ section: EditSection; picks: string[] }>;
  /** legacy combos: sections whose spice the customer picked on their own */
  sectionSpice: Array<{ section: EditSection; levels: string[] }>;
  /** per-part spice combos: every picked part that takes a spice level */
  perItem: boolean;
}

/** What can be changed on a line. `any` is false when there is nothing soft to change (no spice, no combo). */
export function editableParts(line: EditLine): EditableParts & { any: boolean } {
  const spiceLevels = lineSpiceLevels(line);
  const sections = isCombo(line)
    ? (line.food.sections ?? []).map((section) => ({ section, picks: (line.comboSelections?.[section._id] ?? []).filter((id) => typeof id === 'string') })).filter((s) => s.picks.length > 0)
    : [];
  const perItem = isCombo(line) && isPerItemSpice(line.food);
  const sectionSpice = isCombo(line) && !perItem && line.food.hasSpiceLevel ? ownSpiceSections(line.food.sections).map((section) => ({ section, levels: levelsOf(line.food.spiceLevel) })) : [];
  const swappable = sections.some(({ section, picks }) => picks.some((p) => swapChoices(section, p).length > 1));
  return { spiceLevels, sections, sectionSpice, perItem, any: spiceLevels.length > 0 || swappable || sectionSpice.length > 0 || (perItem && sections.length > 0) };
}

const optionName = (section: EditSection | undefined, id: string) => section?.selectedItems.find((o) => o._id === id)?.item?.name ?? 'item';

export type SoftEditInput = { spiceLevel?: unknown; comboSelections?: unknown };
export type SoftEditResult<L> = { ok: true; line: L; changes: SoftChange[] } | { ok: false; error: string };

/**
 * Checks the admin's new spice level and combo picks for one line and returns the changed line (a copy) with the list of changes.
 * Refuses anything that would change the price or is not on offer for this item.
 */
export function applySoftEdit<L extends EditLine>(line: L, input: SoftEditInput, by: { id: string; name?: string }, now: Date = new Date()): SoftEditResult<L> {
  const changes: SoftChange[] = [];
  const next: L = { ...line };

  // 1. the line's spice level
  if (input.spiceLevel !== undefined) {
    const to = clean(input.spiceLevel);
    const from = clean(line.spiceLevel);
    if (to !== from) {
      const allowed = lineSpiceLevels(line);
      if (!allowed.includes(to)) return { ok: false, error: allowed.length ? `Pick one of: ${allowed.join(', ')}.` : 'This item has no spice level to change.' };
      next.spiceLevel = to;
      changes.push({ label: 'Spice', from: from || 'none', to });
    }
  }

  // 2. combo picks and their spice levels
  if (input.comboSelections !== undefined) {
    if (!isCombo(line)) return { ok: false, error: 'This item is not a combo.' };
    if (!input.comboSelections || typeof input.comboSelections !== 'object' || Array.isArray(input.comboSelections)) return { ok: false, error: 'Invalid combo choices.' };
    const before = line.comboSelections ?? {};
    const wanted: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(input.comboSelections as Record<string, unknown>)) {
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return { ok: false, error: 'Invalid combo choices.' };
      wanted[key] = (value as string[]).map((v) => v.trim()).filter(Boolean);
    }
    const sections = line.food.sections ?? [];
    const sectionById = new Map(sections.map((s) => [s._id, s]));

    // picks: the same sections, the same number of picks, options of that section only, and the same total price
    const pickKeys = new Set([...Object.keys(before), ...Object.keys(wanted)].filter((k) => !isComboSpiceKey(k)));
    for (const key of pickKeys) {
      const was = before[key] ?? [];
      const now2 = wanted[key] ?? [];
      const section = sectionById.get(key);
      if (!section) {
        if (JSON.stringify(was) !== JSON.stringify(now2)) return { ok: false, error: 'That combo section is not on this order.' };
        continue;
      }
      if (now2.length !== was.length) return { ok: false, error: `${section.title ?? 'A section'} must keep ${was.length} pick${was.length === 1 ? '' : 's'}.` };
      if (new Set(now2).size !== now2.length) return { ok: false, error: `${section.title ?? 'A section'} has the same item twice.` };
      for (const id of now2) if (!section.selectedItems.some((o) => o._id === id)) return { ok: false, error: `That item is not a choice in ${section.title ?? 'this section'}.` };
      const price = (ids: string[]) => ids.reduce((sum, id) => sum + cents(section.selectedItems.find((o) => o._id === id)?.price), 0);
      if (price(now2) !== price(was)) return { ok: false, error: `That swap changes the price of ${section.title ?? 'the combo'}. Only swaps at the same price are allowed.` };
      const removed = was.filter((id) => !now2.includes(id));
      const added = now2.filter((id) => !was.includes(id));
      if (removed.length || added.length) {
        changes.push({ label: section.title ?? 'Combo', from: removed.map((id) => optionName(section, id)).join(', '), to: added.map((id) => optionName(section, id)).join(', ') });
      }
    }

    // spice keys: drop the ones that no longer mean anything, then every value must be a level on offer
    const pruned = pruneComboSpice(line.food, wanted);
    for (const section of sections) {
      const level = getSectionSpice(pruned, section._id);
      if (level && !levelsOf(line.food.spiceLevel).includes(level)) return { ok: false, error: `Pick a spice level on offer for ${section.title ?? 'this section'}.` };
    }
    // a part or section that had a level must keep one (a new pick has to get a level when it takes one)
    const missingBefore = new Set([
      ...optionsMissingSpice(line.food, before).map((p) => `${p.section._id}:${p.option._id}`),
      ...sectionsMissingSpice(line.food, before).map((s) => String(s._id)),
    ]);
    const missingNow = [...optionsMissingSpice(line.food, pruned).map((p) => ({ key: `${p.section._id}:${p.option._id}`, name: p.option.item?.name ?? 'an item' })), ...sectionsMissingSpice(line.food, pruned).map((s) => ({ key: String(s._id), name: s.title ?? 'a section' }))];
    const newlyMissing = missingNow.filter((m) => !missingBefore.has(m.key));
    if (newlyMissing.length) return { ok: false, error: `Pick a spice level for ${newlyMissing.map((m) => m.name).join(', ')}.` };

    // spice changes, for the history
    for (const section of sections) {
      if (isPerItemSpice(line.food)) {
        for (const id of pruned[section._id] ?? []) {
          const from = (before[section._id] ?? []).includes(id) ? getOptionSpice(before, section._id, id) ?? '' : '';
          const to = getOptionSpice(pruned, section._id, id) ?? '';
          const option = section.selectedItems.find((o) => o._id === id);
          if (from !== to && (from || optionSpiceLevels(line.food, option).length)) changes.push({ label: `${optionName(section, id)} spice`, from: from || 'none', to: to || 'none' });
        }
      } else {
        const from = getSectionSpice(before, section._id) ?? '';
        const to = getSectionSpice(pruned, section._id) ?? '';
        if (from !== to) changes.push({ label: `${section.title ?? 'Section'} spice`, from: from || 'none', to: to || 'none' });
      }
    }
    if (changes.some((c) => c.label !== 'Spice')) next.comboSelections = pruned;
  }

  if (changes.length === 0) return { ok: false, error: 'Nothing changed.' };
  next.softEdits = [...(line.softEdits ?? []), { at: now, by, changes }];
  return { ok: true, line: next, changes };
}

/** One readable line per change, e.g. "Spice: Normal → Mild (Kid Friendly)". */
export const changeText = (c: SoftChange) => `${c.label}: ${c.from} → ${c.to}`;
