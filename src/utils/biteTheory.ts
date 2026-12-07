/**
 * Bite Theory (BT): a yes/no mark on a food item for the Bite Theory brand. Admin-only (reports group BT items together);
 * the website and app never receive it. An item with no mark counts as No. Items in the Bite Theory Specials category
 * (and its sub-categories) were marked Yes once by the backfill; new items are marked in their edit dialog or in bulk.
 */
export const isBiteTheory = (value: unknown): boolean => value === true;

export const biteTheoryLabel = (value: unknown): 'Yes' | 'No' => (isBiteTheory(value) ? 'Yes' : 'No');

/** The list filter on the Food Items page. */
export type BiteTheoryFilter = 'all' | 'yes' | 'no';

export const isBiteTheoryFilter = (value: unknown): value is BiteTheoryFilter => value === 'all' || value === 'yes' || value === 'no';

/** The category whose items (and sub-categories' items) are Bite Theory items. Matched by name, case and spaces ignored. */
export const BITE_THEORY_CATEGORY = 'Bite Theory Specials';

export const isBiteTheoryCategoryName = (name: unknown): boolean =>
  typeof name === 'string' && name.trim().replace(/\s+/g, ' ').toLowerCase() === BITE_THEORY_CATEGORY.toLowerCase();

/**
 * The ids of the Bite Theory Specials categories and every category under them (any depth). Ids are compared as text, so
 * a parent stored as an ObjectId or as a string both count.
 */
export function biteTheoryCategoryIds(categories: Array<{ _id: unknown; name?: unknown; parentCategoryId?: unknown }>): string[] {
  const found = new Set(categories.filter((c) => isBiteTheoryCategoryName(c.name)).map((c) => String(c._id)));
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) {
      const id = String(c._id);
      if (!found.has(id) && c.parentCategoryId != null && found.has(String(c.parentCategoryId))) {
        found.add(id);
        grew = true;
      }
    }
  }
  return [...found];
}
