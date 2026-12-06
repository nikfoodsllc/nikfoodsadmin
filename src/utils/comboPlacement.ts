/**
 * "Add to combos": put one dish into several combos at once (Food Items > a dish > Add to combos).
 * Pure rules, shared by the dialog (preview) and the API route (the real write).
 */

export type PlacementMode = 'replace' | 'add';

export interface ComboOption {
  item: string;
  portion?: string;
  price: number;
  portionId: string;
  isDefault?: boolean;
  isAvailable?: boolean;
  quantity?: number;
  [key: string]: unknown;
}

export interface ComboSection {
  title?: string;
  selectedItems: ComboOption[];
  minSelection?: number;
  maxSelection?: number;
  [key: string]: unknown;
}

export interface DishInfo {
  _id: string;
  name: string;
  itemType: 'simple' | 'portions' | 'combo';
  portions?: string[];
  veg?: boolean;
}

const STAPLE = /staple|roti|chapati|rice|bread|naan|paratha/i;
const SIDE = /veg(etable)?s?\b|sabzi|sabji|side|dry/i;
const CURRY = /curry|dal|dish|main|gravy/i;
const STAPLE_DISH = /chapati|roti|rice|naan|paratha|kulcha|puri|poori/i;
const DRY_DISH = /sabzi|sabji|bhurji|bharta|aloo|gobi|bhindi|turai|karela|kathal|mushroom|mushroon|paneer|veg|baingan|achaari/i;

/**
 * Best guess for which section of a combo a dish belongs in, from the section titles:
 * rice / roti -> the staples section; dry vegetables and paneer dishes -> "vegetable / sabzi"; anything else -> "curry / dish of the day".
 * Returns the section index, or 0 when nothing matches.
 */
export function guessSection(sections: Array<{ title?: string }>, dishName: string): number {
  if (sections.length === 0) return -1;
  const titles = sections.map((s) => String(s.title ?? ''));
  const find = (re: RegExp, not?: RegExp) => titles.findIndex((t) => re.test(t) && !(not && not.test(t)));
  let idx = -1;
  if (STAPLE_DISH.test(dishName)) idx = find(STAPLE);
  else if (DRY_DISH.test(dishName) && !/dal|curry|makhan|makhni|chole|chana|chane|rajma|kadhi/i.test(dishName)) idx = find(SIDE, CURRY);
  if (idx < 0) idx = find(CURRY, STAPLE);
  if (idx < 0) idx = titles.findIndex((t) => !STAPLE.test(t));
  return idx < 0 ? 0 : idx;
}

/** The sizes a dish can go into a combo with ('' = no size, for simple dishes). */
export function sizesOf(dish: DishInfo): string[] {
  return dish.itemType === 'portions' && dish.portions?.length ? dish.portions : [''];
}

export function cleanQuantity(q: unknown): number {
  const n = Math.round(Number(q));
  return Number.isFinite(n) ? Math.max(1, Math.min(99, n)) : 1;
}

/** The option row stored in the combo. Price 0: a combo option's price is charged ON TOP of the combo price, so a dish of the day is included. */
export function optionFor(dish: DishInfo, portion: string, quantity: number): ComboOption {
  const size = portion || '';
  return {
    item: dish._id,
    portion: size,
    price: 0,
    portionId: `${dish._id}-${size || 'default'}`,
    isAvailable: true,
    ...(quantity > 1 ? { quantity } : {}),
  };
}

/**
 * The section after placing the dish.
 * replace: the dish becomes the only choice and the pre-selected one.
 * add: the dish joins the existing choices (not pre-selected, unless the section was empty); if it is already there, its size and
 * quantity are updated in place.
 */
export function placeInSection(section: ComboSection, option: ComboOption, mode: PlacementMode): ComboSection {
  if (mode === 'replace') {
    return { ...section, selectedItems: [{ ...option, isDefault: true }] };
  }
  const items = section.selectedItems ?? [];
  const at = items.findIndex((o) => String(o.item) === option.item);
  if (at >= 0) {
    const next = items.slice();
    const { isDefault } = items[at];
    next[at] = { ...items[at], ...option, isDefault: isDefault === true };
    if (!(option.quantity && option.quantity > 1)) delete next[at].quantity;
    return { ...section, selectedItems: next };
  }
  return { ...section, selectedItems: [...items, { ...option, isDefault: items.length === 0 }] };
}

/** The flat comboItems list kept next to sections for older code (same shape the food-items route writes). */
export function flattenComboItems(sections: ComboSection[]): ComboOption[] {
  return sections.flatMap((s) =>
    (s.selectedItems ?? []).map((o) => ({
      item: String(o.item),
      portion: o.portion,
      price: o.price,
      portionId: o.portionId,
      isDefault: o.isDefault,
      isAvailable: o.isAvailable ?? true,
      ...(o.quantity && o.quantity > 1 ? { quantity: o.quantity } : {}),
    })),
  );
}

/** "Dal Makhni 12Oz x2" for previews. */
export function optionLabel(name: string, portion?: string, quantity?: number, price?: number): string {
  return [name, portion || '', quantity && quantity > 1 ? `x${quantity}` : '', price && price > 0 ? `+$${Number(price.toFixed(2))}` : ''].filter(Boolean).join(' ');
}
