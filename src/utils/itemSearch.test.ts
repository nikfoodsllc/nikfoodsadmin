import { describe, expect, it } from 'vitest';
import { comboPartIds, escapeRegex, itemMatchesSearch, nameMatchesSearch } from './itemSearch';

const names = new Map([['r', 'Rajma'], ['c', 'Chapati'], ['p', 'Palak Paneer']]);
const combo = { _id: 'k', name: 'Veg Combo (Wednesday)', sections: [{ selectedItems: [{ item: 'r' }, { item: 'p' }] }, { selectedItems: [{ item: 'c' }] }] };

describe('itemMatchesSearch', () => {
  it('finds a dish by name and a combo by a dish inside it', () => {
    expect(itemMatchesSearch({ _id: 'r', name: 'Rajma' }, 'rajma', names)).toBe(true);
    expect(itemMatchesSearch(combo, 'rajma', names)).toBe(true);
    expect(itemMatchesSearch(combo, 'palak paneer', names)).toBe(true);
    expect(itemMatchesSearch(combo, 'combo', names)).toBe(true);
    expect(itemMatchesSearch(combo, 'chole', names)).toBe(false);
  });
  it('all typed words must be in one name (not spread across parts)', () => {
    expect(itemMatchesSearch(combo, 'rajma chapati', names)).toBe(false);
  });
  it('reads the older comboItems list and ignores unknown ids', () => {
    expect(comboPartIds({ comboItems: [{ item: 'c' }], sections: [{ selectedItems: [{ item: 'c' }, {}] }] })).toEqual(['c']);
    expect(itemMatchesSearch({ _id: 'x', name: 'Box', comboItems: [{ item: 'zz' }] }, 'rajma', names)).toBe(false);
  });
  it('empty search matches everything; regex text is escaped', () => {
    expect(nameMatchesSearch('Rajma', '  ')).toBe(true);
    expect(new RegExp(escapeRegex('(1/2Lb)+'), 'i').test('Halwa (1/2Lb)+')).toBe(true);
  });
});
