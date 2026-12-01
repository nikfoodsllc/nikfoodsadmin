import { describe, expect, it } from 'vitest';
import { applySidebarOrder, entryKey, isDefaultSidebarOrder, moveSidebarEntry, sidebarOrderOf } from './sidebarOrder';

const menu = [
  { title: 'Order', children: [{ title: 'Order', href: '/admin/orders' }, { title: 'Create', href: '/admin/create-order' }] },
  { title: 'Reporting', children: [{ title: 'Dashboard', href: '/admin/dashboard' }, { title: 'Kitchen', href: '/admin/reports/kitchen' }, { title: 'Packing', href: '/admin/reports/packing' }] },
  { title: 'Manage Days', href: '/admin/manage-days' },
  { title: 'User Administration', children: [{ title: 'All Users', href: '/admin/all-users' }] },
];
const titles = (l: Array<{ title: string }>) => l.map((x) => x.title);

describe('sidebar order', () => {
  it('keys are stable and valid', () => {
    expect(entryKey(menu[0])).toBe('g-order');
    expect(entryKey(menu[1].children![1])).toBe('p-reports-kitchen');
    expect(entryKey(menu[3])).toBe('g-user-administration');
    for (const k of sidebarOrderOf(menu)) expect(k).toMatch(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
  });
  it('no saved order = default menu, same object', () => {
    expect(applySidebarOrder(menu, [])).toBe(menu);
  });
  it('moves top entries and pages inside a group, round-trips through the saved keys', () => {
    let m = moveSidebarEntry(menu, null, 1, 0);
    m = moveSidebarEntry(m, 'g-reporting', 2, 0);
    expect(titles(m)).toEqual(['Reporting', 'Order', 'Manage Days', 'User Administration']);
    expect(titles(m[0].children!)).toEqual(['Packing', 'Dashboard', 'Kitchen']);
    const again = applySidebarOrder(menu, sidebarOrderOf(m));
    expect(titles(again)).toEqual(titles(m));
    expect(titles(again[0].children!)).toEqual(['Packing', 'Dashboard', 'Kitchen']);
    expect(isDefaultSidebarOrder(menu, again)).toBe(false);
    expect(isDefaultSidebarOrder(menu, applySidebarOrder(menu, sidebarOrderOf(menu)))).toBe(true);
    expect(titles(menu)).toEqual(['Order', 'Reporting', 'Manage Days', 'User Administration']);
  });
  it('an entry added to the menu later keeps its default place; unknown saved keys are ignored', () => {
    const saved = ['g-reporting', 'g-order', 'p-manage-days', 'g-gone', 'p-reports-packing'];
    const r = applySidebarOrder(menu, saved);
    expect(titles(r)).toEqual(['Reporting', 'Order', 'Manage Days', 'User Administration']);
    // Dashboard and Kitchen were not in the saved list: they keep their default slots
    expect(titles(r[0].children!)).toEqual(['Dashboard', 'Kitchen', 'Packing']);
  });
});
