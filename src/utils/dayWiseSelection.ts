/** Menu builder: put one item on every shown day, or take it off all of them ("All week" checkbox on a row). */

export interface DayItems {
  day: string;
  items: string[];
}

/** 'all' = on every shown day, 'some' = on at least one, 'none' = on none (or no days shown). */
export function weekState(value: DayItems[], days: string[], itemId: string): 'all' | 'some' | 'none' {
  if (days.length === 0) return 'none';
  const on = days.filter((d) => value.find((v) => v.day === d)?.items.includes(itemId)).length;
  return on === 0 ? 'none' : on === days.length ? 'all' : 'some';
}

/** New list with the item added to (on) or removed from (off) every shown day. Other items and other days are kept; the input is not changed. */
export function setItemOnDays(value: DayItems[], days: string[], itemId: string, on: boolean): DayItems[] {
  const shown = new Set(days);
  const next = value.map((v) => {
    if (!shown.has(v.day)) return v;
    const has = v.items.includes(itemId);
    if (on && !has) return { ...v, items: [...v.items, itemId] };
    if (!on && has) return { ...v, items: v.items.filter((id) => id !== itemId) };
    return v;
  });
  if (on) for (const d of days) if (!next.some((v) => v.day === d)) next.push({ day: d, items: [itemId] });
  return next;
}

/**
 * Move an item one place up (-1) or down (+1) among `groupIds` (the picked items of its sub-category on that day) by swapping it
 * with its neighbour in the day's full list. The day's list order is what Save Changes stores as the sequence.
 */
export function moveInDay(items: string[], groupIds: string[], itemId: string, dir: -1 | 1): string[] {
  const ordered = groupIds.filter((id) => items.includes(id)).sort((a, b) => items.indexOf(a) - items.indexOf(b));
  const at = ordered.indexOf(itemId);
  const other = ordered[at + dir];
  if (at < 0 || !other) return items;
  const next = items.slice();
  const i = next.indexOf(itemId);
  const j = next.indexOf(other);
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/**
 * Drag-and-drop inside one sub-category on one day: move the group item at `from` to `to` (indexes in the group's current
 * order). The group's slots in the day's list are refilled in the new order; other items keep their places.
 */
export function reorderGroupInDay(items: string[], groupIds: string[], from: number, to: number): string[] {
  const ordered = groupIds.filter((id) => items.includes(id)).sort((a, b) => items.indexOf(a) - items.indexOf(b));
  if (from === to || from < 0 || to < 0 || from >= ordered.length || to >= ordered.length) return items;
  const moved = ordered.slice();
  const [it] = moved.splice(from, 1);
  moved.splice(to, 0, it);
  const slots = ordered.map((id) => items.indexOf(id)).sort((a, b) => a - b);
  const next = items.slice();
  slots.forEach((slot, k) => { next[slot] = moved[k]; });
  return next;
}
