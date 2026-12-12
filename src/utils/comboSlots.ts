/**
 * Combo slot: which part of a day's combo a dish fills, so importing the week's menu can update the combos too.
 *  - veg_curry:  the "Veg Curry of the Day" of that day's Veg Combo (Rajma, Dal Makhani, Kale Chane)
 *  - vegetable:  the "Vegetable of the Day" of that day's Veg Combo (Bhindi, Kathal, Aloo Gobi)
 *  - nonveg:     the "Non Veg Dish of the Day" of that day's Non-Veg Combo
 *  - none:       never put into a combo (sweets, pickles, snacks, rice, breads ...)
 * An item with no value is "not set": the import leaves it out of the combos until it is set.
 * Pure rules, shared by the Food Items page, the import dialog and the API routes.
 */
import { guessSection, type ComboOption, type ComboSection } from '@/utils/comboPlacement';
import { weekdayIn } from '@/utils/menuImport';

export type ComboSlot = 'veg_curry' | 'vegetable' | 'nonveg' | 'none';
export type FillSlot = Exclude<ComboSlot, 'none'>;

export const COMBO_SLOTS: ComboSlot[] = ['veg_curry', 'vegetable', 'nonveg', 'none'];
export const NOT_SET_SLOT_LABEL = 'Not set';

const LABELS: Record<ComboSlot, string> = {
  veg_curry: 'Veg curry',
  vegetable: 'Vegetable',
  nonveg: 'Non-veg dish',
  none: 'Not in combos',
};

export function isComboSlot(value: unknown): value is ComboSlot {
  return value === 'veg_curry' || value === 'vegetable' || value === 'nonveg' || value === 'none';
}

export function comboSlotLabel(value: unknown): string {
  return isComboSlot(value) ? LABELS[value] : NOT_SET_SLOT_LABEL;
}

/** The Food Items filter: everything, one slot, or only items still to be set. */
export type ComboSlotFilter = 'all' | ComboSlot | 'not_set';

export function isComboSlotFilter(value: unknown): value is ComboSlotFilter {
  return value === 'all' || value === 'not_set' || isComboSlot(value);
}

/** The slot a combo section stands for, from its title and whether the combo is veg. Staples (rice, roti) and anything else: null. */
export function sectionSlot(title: string, comboIsVeg: boolean): FillSlot | null {
  const t = title.toLowerCase();
  if (/staple|roti|chapati|rice|bread|naan|paratha|poori|puri|batter|kachori/.test(t)) return null;
  if (!comboIsVeg) return /non.?veg|dish|curry|main|chicken|meat|gravy/.test(t) ? 'nonveg' : null;
  if (/vegetable|sabzi|sabji|\bdry\b|side/.test(t)) return 'vegetable';
  if (/curry|dal|dish|main|gravy/.test(t)) return 'veg_curry';
  return null;
}

/** Is this a day's main Veg or Non-Veg Combo ("Veg Combo (Our Bestseller for Thursday)")? Other combos (Idli Sambhar, Poori Aloo) are not. */
export function dailyComboWeekday(name: string): number | null {
  if (!/combo/i.test(name) || /saver|batter/i.test(name)) return null;
  return weekdayIn(name);
}

export interface SlotDish {
  _id: string;
  name: string;
  veg?: boolean;
  itemType?: 'simple' | 'portions' | 'combo';
  portions?: string[];
  comboSlot?: unknown;
}

export interface SlotCombo {
  _id: string;
  name: string;
  veg?: boolean;
  available?: boolean;
  sections?: ComboSection[];
}

/**
 * A suggestion for an item that has no slot yet. First choice: the slot of a daily combo section the dish already sits in
 * (Kale Chane in "Veg Curry of the Day" -> veg_curry). Otherwise a guess from the name, as Add to combos does
 * (dry vegetables -> vegetable, curries and dals -> veg curry or non-veg dish), and none for everything else.
 */
export function suggestSlot(dish: SlotDish, combos: SlotCombo[]): ComboSlot {
  if (dish.itemType === 'combo') return 'none';
  const counts = new Map<FillSlot, number>();
  for (const c of combos) {
    if (dailyComboWeekday(c.name) === null) continue;
    for (const s of c.sections ?? []) {
      if (!(s.selectedItems ?? []).some((o) => String(o.item) === dish._id)) continue;
      const slot = sectionSlot(String(s.title ?? ''), c.veg === true);
      if (slot) counts.set(slot, (counts.get(slot) ?? 0) + 1);
    }
  }
  if (counts.size) return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const name = dish.name;
  if (/chapati|roti|rice|naan|paratha|kulcha|puri|poori|pickle|achar|raita|halwa|kheer|ladoo|laddu|barfi|sweet|gulab|jalebi|samosa|pakora|kachori|momo|roll|batter|papad|chutney|lassi|chai|cake|cookie|namkeen|mathri|paare/i.test(name)) return 'none';
  if (dish.veg !== true) return /chicken|mutton|lamb|goat|fish|prawn|shrimp|egg|keema|meat/i.test(name) ? 'nonveg' : 'none';
  const sections: ComboSection[] = [{ title: 'Curry', selectedItems: [] }, { title: 'Vegetable', selectedItems: [] }];
  const isDry = guessSection(sections, name) === 1;
  if (isDry) return 'vegetable';
  return /dal|daal|curry|makhan|makhni|chole|chana|chane|rajma|kadhi|korma|masala|paneer|kofta|sambhar|lobia|moong|urad|kadai|kadhai/i.test(name) ? 'veg_curry' : 'none';
}

const ounces = (portion: string): number | null => {
  const m = /(\d+(?:\.\d+)?)\s*oz/i.exec(portion);
  if (m) return Number(m[1]);
  const lb = /(\d+(?:\.\d+)?|1\/2)\s*lb/i.exec(portion);
  if (lb) return (lb[1] === '1/2' ? 0.5 : Number(lb[1])) * 16;
  return null;
};

/**
 * The size the new dish goes into the combo with: the same size the combo used before when the dish has it (12Oz stays 12Oz),
 * else the dish's size closest to it, else its first size; '' for a dish without sizes.
 */
export function sizeFor(dish: SlotDish, previous?: string): string {
  const sizes = dish.itemType === 'portions' && dish.portions?.length ? dish.portions : [];
  if (sizes.length === 0) return '';
  if (previous && sizes.includes(previous)) return previous;
  const want = previous ? ounces(previous) : null;
  if (want !== null) {
    const ranked = sizes.map((s) => ({ s, d: Math.abs((ounces(s) ?? 1e9) - want) })).sort((a, b) => a.d - b.d);
    if (ranked[0].d < 1e8) return ranked[0].s;
  }
  return sizes[0];
}

function optionFor(dish: SlotDish, portion: string, quantity: number | undefined, isDefault: boolean): ComboOption {
  return {
    item: dish._id,
    portion,
    price: 0,
    portionId: `${dish._id}-${portion || 'default'}`,
    isAvailable: true,
    isDefault,
    ...(quantity && quantity > 1 ? { quantity } : {}),
  };
}

/**
 * The new choices of one combo section: the first dish replaces the dish of the day and is pre-selected, the others are added as
 * extra choices the customer can pick instead. Size and quantity follow what the section's pre-selected choice used before.
 */
export function newSectionChoices(section: ComboSection, dishes: SlotDish[]): ComboOption[] {
  const old = section.selectedItems ?? [];
  const base = old.find((o) => o.isDefault) ?? old[0];
  return dishes.map((d, i) => optionFor(d, sizeFor(d, base?.portion), base?.quantity, i === 0));
}

const sameChoices = (a: ComboOption[], b: ComboOption[]): boolean =>
  a.length === b.length && a.every((o, i) => String(o.item) === String(b[i].item) && (o.portion ?? '') === (b[i].portion ?? '') && Boolean(o.isDefault) === Boolean(b[i].isDefault));

export interface ComboChange {
  /** stable id of the change: combo id + section index */
  key: string;
  date: string;
  comboId: string;
  comboName: string;
  sectionIndex: number;
  sectionTitle: string;
  slot: FillSlot;
  before: ComboOption[];
  after: ComboOption[];
  /** an earlier date with this weekday is still open: its customers get the new dishes too */
  openEarlier?: string;
}

export interface PlanDay {
  date: string;
  itemIds: string[];
}

/**
 * What importing these days does to the daily combos. For each day: the dishes with a slot, in the order typed; the day's Veg Combo
 * gets the first veg curry and the first vegetable (more of each become extra choices), the Non-Veg Combo the first non-veg dish.
 * A slot with no dish that day is left as it is; staples are never touched. `openDates` (days customers can still order, today on)
 * are used to warn when an earlier day with the same weekday is still open, because a combo is one item per weekday, not per date.
 * Pass a function to give each combo its own list (the server lists only open days on which that combo is on a visible menu).
 */
export function planComboChanges(
  days: PlanDay[],
  dishes: Map<string, SlotDish>,
  combos: SlotCombo[],
  openDates: string[] | ((comboId: string) => string[]),
  today: string,
): ComboChange[] {
  const changes: ComboChange[] = [];
  const claimed = new Set<string>();
  // later days win when two imported days share a weekday (the combo can only hold one menu); handled by going from the last day back
  const sortedDays = [...days].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)).sort((a, b) => b.date.localeCompare(a.date));
  for (const day of sortedDays) {
    const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
    const bySlot: Record<FillSlot, SlotDish[]> = { veg_curry: [], vegetable: [], nonveg: [] };
    for (const id of day.itemIds) {
      const dish = dishes.get(id);
      if (!dish || dish.itemType === 'combo' || !isComboSlot(dish.comboSlot) || dish.comboSlot === 'none') continue;
      if (!bySlot[dish.comboSlot].some((d) => d._id === dish._id)) bySlot[dish.comboSlot].push(dish);
    }
    for (const combo of combos) {
      if (combo.available === false || dailyComboWeekday(combo.name) !== weekday) continue;
      const open = typeof openDates === 'function' ? openDates(combo._id) : openDates;
      const openEarlier = open.filter((d) => d >= today && d < day.date && new Date(`${d}T12:00:00Z`).getUTCDay() === weekday).sort()[0];
      (combo.sections ?? []).forEach((section, sectionIndex) => {
        const slot = sectionSlot(String(section.title ?? ''), combo.veg === true);
        if (!slot || bySlot[slot].length === 0) return;
        const key = `${combo._id}:${sectionIndex}`;
        if (claimed.has(key)) return;
        claimed.add(key);
        const before = section.selectedItems ?? [];
        const after = newSectionChoices(section, bySlot[slot]);
        if (sameChoices(before, after)) return;
        changes.push({ key, date: day.date, comboId: combo._id, comboName: combo.name, sectionIndex, sectionTitle: String(section.title ?? ''), slot, before, after, ...(openEarlier ? { openEarlier } : {}) });
      });
    }
  }
  return changes.sort((a, b) => a.date.localeCompare(b.date) || a.comboName.localeCompare(b.comboName) || a.sectionIndex - b.sectionIndex);
}

export interface ComboPlacement {
  /** date + combo id */
  key: string;
  date: string;
  comboId: string;
  comboName: string;
}

/**
 * The daily combos that belong on each imported day's menu: a day's Veg Combo when one of its dishes fills the veg curry or the
 * vegetable slot, its Non-Veg Combo when one fills the non-veg slot. Whether the combo's dishes change or not does not matter
 * (the combo may already hold that dish). Combos switched off (available false) are left out.
 */
export function planComboPlacements(days: PlanDay[], dishes: Map<string, SlotDish>, combos: SlotCombo[]): ComboPlacement[] {
  const out: ComboPlacement[] = [];
  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
    const filled = new Set<FillSlot>();
    for (const id of day.itemIds) {
      const dish = dishes.get(id);
      if (dish && dish.itemType !== 'combo' && isComboSlot(dish.comboSlot) && dish.comboSlot !== 'none') filled.add(dish.comboSlot);
    }
    if (filled.size === 0) continue;
    for (const combo of combos) {
      if (combo.available === false || dailyComboWeekday(combo.name) !== weekday) continue;
      const fits = (combo.sections ?? []).some((s) => {
        const slot = sectionSlot(String(s.title ?? ''), combo.veg === true);
        return slot !== null && filled.has(slot);
      });
      if (fits && !out.some((p) => p.key === `${day.date}:${combo._id}`)) out.push({ key: `${day.date}:${combo._id}`, date: day.date, comboId: combo._id, comboName: combo.name });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.comboName.localeCompare(b.comboName));
}
