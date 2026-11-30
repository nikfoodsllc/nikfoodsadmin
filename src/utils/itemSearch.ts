/** True when every word typed in the search box appears in the item name (any order, any case). */
export function nameMatchesSearch(name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = name.toLowerCase();
  return words.every((word) => text.includes(word));
}

interface SearchableItem {
  _id: string;
  name: string;
  sections?: Array<{ selectedItems?: Array<{ item?: unknown }> }>;
  comboItems?: Array<{ item?: unknown }>;
}

/** The dish ids inside a combo (its sections' choices, plus the older flat comboItems list). */
export function comboPartIds(item: Pick<SearchableItem, 'sections' | 'comboItems'>): string[] {
  const ids = new Set<string>();
  for (const s of item.sections ?? []) for (const o of s.selectedItems ?? []) if (o?.item) ids.add(String(o.item));
  for (const o of item.comboItems ?? []) if (o?.item) ids.add(String(o.item));
  return [...ids];
}

/**
 * Search that also finds combos by what is inside them: "rajma" matches Rajma and every combo with Rajma as a choice.
 * nameById holds the names of all dishes (to look up a combo's parts).
 */
export function itemMatchesSearch(item: SearchableItem, query: string, nameById: Map<string, string>): boolean {
  if (nameMatchesSearch(item.name, query)) return true;
  return comboPartIds(item).some((id) => {
    const partName = nameById.get(id);
    return partName !== undefined && nameMatchesSearch(partName, query);
  });
}

/** Typed text as a literal regex (a search for "(" or "+" must not break the query). */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
