/**
 * Each admin can arrange the left menu: the order of the top entries and, inside a group, the order of its pages.
 * Saved per admin through the table-preferences route (table 'sidebar'): `order` = the top keys in order, followed by the
 * child keys of every group in order. Unknown keys are ignored; entries added to the menu later keep their default place.
 */

export interface SidebarEntry {
  title: string;
  href?: string;
  children?: SidebarEntry[];
}

/** stable key: groups by title ('g-order'), pages by address ('p-reports-kitchen'); fits the preferences key rules */
export function entryKey(entry: SidebarEntry): string {
  const base = entry.href
    ? 'p-' + entry.href.replace(/^\/admin\/?/, '').replace(/[^A-Za-z0-9]+/g, '-')
    : 'g-' + entry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return base.replace(/-+$/, '').slice(0, 40) || 'p-home';
}

function arrange<T extends SidebarEntry>(list: T[], order: string[]): T[] {
  const rank = new Map(order.map((k, i) => [k, i]));
  const known = list.filter((e) => rank.has(entryKey(e))).sort((a, b) => rank.get(entryKey(a))! - rank.get(entryKey(b))!);
  const out = [...known];
  list.forEach((e, defaultIndex) => {
    if (!rank.has(entryKey(e))) out.splice(Math.min(defaultIndex, out.length), 0, e);
  });
  return out;
}

/** The menu in the admin's saved order. Children never leave their group. Input is not changed. */
export function applySidebarOrder<T extends SidebarEntry>(items: T[], order: string[]): T[] {
  if (!order.length) return items;
  return arrange(items, order).map((item) => (item.children ? { ...item, children: arrange(item.children as T[], order) } : item));
}

/** The keys to save for a menu as it is shown now. */
export function sidebarOrderOf(items: SidebarEntry[]): string[] {
  return [...items.map(entryKey), ...items.flatMap((i) => (i.children ?? []).map(entryKey))];
}

/** Same order as the default menu (then nothing needs saving). */
export function isDefaultSidebarOrder(items: SidebarEntry[], arranged: SidebarEntry[]): boolean {
  return sidebarOrderOf(items).join('|') === sidebarOrderOf(arranged).join('|');
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m);
  return next;
}

/** Move a top entry (groupKey null) or a page inside its group. */
export function moveSidebarEntry<T extends SidebarEntry>(items: T[], groupKey: string | null, from: number, to: number): T[] {
  if (groupKey === null) return move(items, from, to);
  return items.map((i) => (entryKey(i) === groupKey && i.children ? { ...i, children: move(i.children, from, to) } : i));
}
