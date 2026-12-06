/**
 * Import menu: a combo brings its family with it. Typing "Chole Bhature" picks a Chole Bhature Combo; the import then also
 * puts the combo's other sizes (12Oz + 2 Bhature, 16Oz + 4 Bhature) and its parts (Dilli Wale Chole, Bhature (2Pc)) on the day,
 * because a combo can only be ordered when its parts are on the menu too.
 * The daily Veg / Non-Veg Combos are left alone: their parts are changed by the Combo Slot step from the dishes typed that day.
 */
import { dailyComboWeekday } from '@/utils/comboSlots';
import { normalizeName } from '@/utils/menuImport';

export interface FamilyItem {
  _id: string;
  name: string;
  itemType?: string;
  available?: boolean;
  sections?: Array<{ selectedItems?: Array<{ item?: unknown; portion?: string; quantity?: number; price?: number }> }>;
}

/** retired items ("DECOMM_Chole Bhature Combo") are never added on their own */
export const isRetired = (name: string): boolean => /^\s*decomm/i.test(name);

/** the name without sizes and counts, so all sizes of a combo share it: "Chole Bhature Combo (16Oz + 4 Bhature)" -> "chole bhature combo" */
export function comboFamilyKey(name: string): string {
  return normalizeName(name.replace(/\([^)]*\)/g, ' '))
    .split(' ')
    .map((w) => w.replace(/^\d+/, ''))
    .filter((w) => w && !['x', 'n', 'and', 'with', 's'].includes(w))
    .join(' ');
}

/** What else goes on the menu with this item: the combo's other sizes, then the parts of all of them. Empty for anything but a combo. */
export function comboExtras(itemId: string, items: FamilyItem[]): string[] {
  const byId = new Map(items.map((i) => [String(i._id), i]));
  const self = byId.get(itemId);
  if (!self || self.itemType !== 'combo' || dailyComboWeekday(self.name) !== null) return [];
  const usable = (i: FamilyItem | undefined): i is FamilyItem => !!i && i.available !== false && !isRetired(i.name);
  const key = comboFamilyKey(self.name);
  const sizes = items.filter((i) => String(i._id) !== itemId && i.itemType === 'combo' && usable(i) && comboFamilyKey(i.name) === key);
  const out: string[] = sizes.map((i) => String(i._id));
  for (const combo of [self, ...sizes]) {
    for (const s of combo.sections ?? []) {
      for (const o of s.selectedItems ?? []) {
        const id = String(o?.item ?? '');
        if (id && id !== itemId && !out.includes(id) && usable(byId.get(id))) out.push(id);
      }
    }
  }
  return out;
}

/** The parts a combo lists (every choice of every section), each once, in order. Empty for anything but a combo. */
export function comboPartIds(item: FamilyItem | undefined): string[] {
  if (!item || item.itemType !== 'combo') return [];
  const out: string[] = [];
  for (const s of item.sections ?? []) {
    for (const o of s.selectedItems ?? []) {
      const id = String(o?.item ?? '');
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}
