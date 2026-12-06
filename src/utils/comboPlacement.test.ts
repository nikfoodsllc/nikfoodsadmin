import { describe, expect, it } from 'vitest';
import { cleanQuantity, flattenComboItems, guessSection, optionFor, optionLabel, placeInSection, sizesOf, type ComboSection, type DishInfo } from './comboPlacement';

const vegTue = [{ title: 'Veg Curry of the Day' }, { title: 'Sabzi of the Day' }, { title: 'Choice of Staple' }];
const vegThu = [{ title: 'Veg Curry of the Day' }, { title: 'Vegetable of the Day' }, { title: 'Choice of Staples' }];
const nonVeg = [{ title: 'Non-Veg dish of the day' }, { title: 'Choice of Staples' }];

const dal: DishInfo = { _id: 'dal', name: 'Dal Makhni', itemType: 'portions', portions: ['8Oz', '12Oz', '16Oz'] };

describe('guessSection', () => {
  it('puts curries in the curry section', () => {
    expect(guessSection(vegTue, 'Dal Makhni')).toBe(0);
    expect(guessSection(vegThu, 'Rajma')).toBe(0);
    expect(guessSection(vegThu, 'Paneer Makhani Curry')).toBe(0);
    expect(guessSection(nonVeg, 'Butter Chicken')).toBe(0);
  });
  it('puts dry vegetables in the vegetable / sabzi section', () => {
    expect(guessSection(vegTue, 'Masala Turai')).toBe(1);
    expect(guessSection(vegThu, 'Shahi Paneer')).toBe(1);
    expect(guessSection(vegThu, 'Baingan Bharta')).toBe(1);
  });
  it('puts rice and roti in the staples section', () => {
    expect(guessSection(vegTue, 'Jeera Rice')).toBe(2);
    expect(guessSection(nonVeg, 'Chapati')).toBe(1);
  });
  it('falls back to the first non-staple section, and handles no sections', () => {
    expect(guessSection([{ title: 'Main' }, { title: 'Rice' }], 'Something New')).toBe(0);
    expect(guessSection([{ title: 'Pick one' }], 'Chapati')).toBe(0);
    expect(guessSection([], 'Dal')).toBe(-1);
  });
});

describe('placeInSection', () => {
  const section: ComboSection = {
    title: 'Veg Curry of the Day',
    minSelection: 1,
    maxSelection: 1,
    selectedItems: [{ item: 'rajma', portion: '12Oz', price: 0, portionId: 'rajma-12Oz', isDefault: true, isAvailable: true }],
  };
  it('replace: the dish is the only choice and pre-selected, other section settings kept', () => {
    const r = placeInSection(section, optionFor(dal, '12Oz', 1), 'replace');
    expect(r.selectedItems).toEqual([{ item: 'dal', portion: '12Oz', price: 0, portionId: 'dal-12Oz', isAvailable: true, isDefault: true }]);
    expect(r.title).toBe('Veg Curry of the Day');
    expect(r.maxSelection).toBe(1);
  });
  it('add: joins the choices, not pre-selected; the old default stays', () => {
    const r = placeInSection(section, optionFor(dal, '8Oz', 2), 'add');
    expect(r.selectedItems.map((o) => [o.item, o.isDefault, o.quantity])).toEqual([['rajma', true, undefined], ['dal', false, 2]]);
  });
  it('add to an empty section makes it the default', () => {
    const r = placeInSection({ title: 'x', selectedItems: [] }, optionFor(dal, '8Oz', 1), 'add');
    expect(r.selectedItems[0].isDefault).toBe(true);
  });
  it('add when already there updates size / quantity in place and keeps its default flag', () => {
    const withDal = placeInSection(section, optionFor(dal, '8Oz', 3), 'add');
    const again = placeInSection(withDal, optionFor(dal, '16Oz', 1), 'add');
    expect(again.selectedItems).toHaveLength(2);
    expect(again.selectedItems[1]).toMatchObject({ item: 'dal', portion: '16Oz', portionId: 'dal-16Oz', isDefault: false });
    expect(again.selectedItems[1].quantity).toBeUndefined();
  });
  it('does not change the section it was given', () => {
    placeInSection(section, optionFor(dal, '12Oz', 1), 'replace');
    expect(section.selectedItems[0].item).toBe('rajma');
  });
});

describe('helpers', () => {
  it('option price is always 0 (included in the combo)', () => {
    expect(optionFor(dal, '16Oz', 1).price).toBe(0);
    expect(optionFor({ _id: 'c', name: 'Chapati', itemType: 'simple' }, '', 4)).toEqual({ item: 'c', portion: '', price: 0, portionId: 'c-default', isAvailable: true, quantity: 4 });
  });
  it('sizes, quantity, labels, flatten', () => {
    expect(sizesOf(dal)).toEqual(['8Oz', '12Oz', '16Oz']);
    expect(sizesOf({ _id: 'c', name: 'Chapati', itemType: 'simple' })).toEqual(['']);
    expect([cleanQuantity('4'), cleanQuantity(0), cleanQuantity(500), cleanQuantity('x')]).toEqual([4, 1, 99, 1]);
    expect(optionLabel('Chapati', '', 4)).toBe('Chapati x4');
    expect(optionLabel('Dal Makhni', '12Oz', 1)).toBe('Dal Makhni 12Oz');
    expect(optionLabel('Dal Makhni', '12Oz', 1, 2)).toBe('Dal Makhni 12Oz +$2');
    expect(optionLabel('Chapati', '', 4, 0)).toBe('Chapati x4');
    const flat = flattenComboItems([{ selectedItems: [optionFor(dal, '12Oz', 2)] }, { selectedItems: [{ item: 'r', price: 0, portionId: 'r-default' }] }]);
    expect(flat).toEqual([
      { item: 'dal', portion: '12Oz', price: 0, portionId: 'dal-12Oz', isDefault: undefined, isAvailable: true, quantity: 2 },
      { item: 'r', portion: undefined, price: 0, portionId: 'r-default', isDefault: undefined, isAvailable: true },
    ]);
  });
});
