import { describe, expect, it } from 'vitest';
import { biteTheoryCategoryIds, biteTheoryLabel, isBiteTheory, isBiteTheoryCategoryName, isBiteTheoryFilter } from './biteTheory';

describe('Bite Theory flag', () => {
  it('only true counts as Yes', () => {
    expect(isBiteTheory(true)).toBe(true);
    expect([false, undefined, null, 'true', 1].some(isBiteTheory)).toBe(false);
    expect(biteTheoryLabel(true)).toBe('Yes');
    expect(biteTheoryLabel(undefined)).toBe('No');
    expect(['all', 'yes', 'no'].every(isBiteTheoryFilter)).toBe(true);
    expect(isBiteTheoryFilter('maybe')).toBe(false);
  });

  it('matches the category name loosely', () => {
    expect(isBiteTheoryCategoryName('Bite Theory Specials')).toBe(true);
    expect(isBiteTheoryCategoryName('  bite  theory specials ')).toBe(true);
    expect(isBiteTheoryCategoryName('Bite Theory')).toBe(false);
    expect(isBiteTheoryCategoryName(undefined)).toBe(false);
  });

  it('finds the category and everything under it, at any depth', () => {
    const cats = [
      { _id: 'bt', name: 'Bite Theory Specials' },
      { _id: 'rolls', name: 'Rolls', parentCategoryId: 'bt' },
      { _id: 'wraps', name: 'Wraps', parentCategoryId: { toString: () => 'rolls' } },
      { _id: 'sweets', name: 'Indian Sweets' },
      { _id: 'barfi', name: 'Barfi', parentCategoryId: 'sweets' },
    ];
    expect(biteTheoryCategoryIds(cats).sort()).toEqual(['bt', 'rolls', 'wraps']);
    expect(biteTheoryCategoryIds([{ _id: 'x', name: 'Pickles' }])).toEqual([]);
  });
});

import { splitBiteTheory, withBiteTheory } from './kitchenDashboard';

describe('Kitchen Dashboard Bite Theory grouping', () => {
  it('marks by name and splits keeping order', () => {
    const block = { items: [{ name: 'Aloo' }, { name: 'BT Roll ' }, { name: 'Chole' }, { name: 'BT Wrap' }], combos: [{ name: 'BT Box' }, { name: 'Veg Combo' }] } as never;
    const marked = withBiteTheory(block, new Set(['BT Roll', 'BT Wrap', 'BT Box'])) as unknown as { items: Array<{ name: string; bt: boolean }>; combos: Array<{ name: string; bt: boolean }> };
    const items = splitBiteTheory(marked.items);
    expect(items.other.map((i) => i.name)).toEqual(['Aloo', 'Chole']);
    expect(items.bt.map((i) => i.name)).toEqual(['BT Roll ', 'BT Wrap']);
    expect(splitBiteTheory(marked.combos).bt.map((c) => c.name)).toEqual(['BT Box']);
  });
});
