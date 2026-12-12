import { describe, expect, it } from 'vitest';
import { comboSlotLabel, dailyComboWeekday, planComboChanges, planComboPlacements, sectionSlot, sizeFor, suggestSlot, type SlotCombo, type SlotDish } from './comboSlots';

const dish = (id: string, name: string, extra: Partial<SlotDish> = {}): SlotDish => ({ _id: id, name, veg: true, itemType: 'portions', portions: ['8Oz', '12Oz', '16Oz'], ...extra });

const vegCombo = (id: string, weekday: string, curry: string, veg: string): SlotCombo => ({
  _id: id,
  name: `Veg Combo (Our Bestseller for ${weekday})`,
  veg: true,
  sections: [
    { title: 'Veg Curry of the Day', selectedItems: [{ item: curry, portion: '12Oz', price: 0, portionId: `${curry}-12Oz`, isDefault: true }] },
    { title: 'Vegetable of the Day', selectedItems: [{ item: veg, portion: '8Oz', price: 0, portionId: `${veg}-8Oz`, isDefault: true }] },
    { title: 'Choice of Staples', selectedItems: [{ item: 'chapati', portion: '', price: 0, portionId: 'chapati-default', isDefault: true, quantity: 4 }] },
  ],
});
const nonVegCombo = (id: string, weekday: string, dishId: string): SlotCombo => ({
  _id: id,
  name: `Non-Veg Combo (Our Bestseller for ${weekday})`,
  veg: false,
  sections: [
    { title: 'Non Veg Dish of the Day', selectedItems: [{ item: dishId, portion: '12Oz', price: 0, portionId: `${dishId}-12Oz`, isDefault: true }] },
    { title: 'Choice of Staple', selectedItems: [] },
  ],
});

describe('sectionSlot', () => {
  it('maps the real section titles', () => {
    expect(sectionSlot('Veg Curry of the Day', true)).toBe('veg_curry');
    expect(sectionSlot('Vegetable of the Day', true)).toBe('vegetable');
    expect(sectionSlot('Choice of Staples', true)).toBeNull();
    expect(sectionSlot('Non Veg Dish of the Day', false)).toBe('nonveg');
    expect(sectionSlot('Choice of Staple', false)).toBeNull();
  });
});

describe('dailyComboWeekday', () => {
  it('only the daily Veg / Non-Veg combos', () => {
    expect(dailyComboWeekday('Veg Combo (Our Bestseller for Thursday)')).toBe(4);
    expect(dailyComboWeekday('Veg. Combo (Best Seller for Wednesday)')).toBe(3);
    expect(dailyComboWeekday('Non-Veg Combo (Our Bestseller for Friday)')).toBe(5);
    expect(dailyComboWeekday('Idli Sambhar 16Oz 6Pcs')).toBeNull();
    expect(dailyComboWeekday('Dosa Batter (Saver Combo) 32Oz x 2')).toBeNull();
  });
});

describe('sizeFor', () => {
  it('keeps the size, else the closest, else the first; none for simple dishes', () => {
    expect(sizeFor(dish('a', 'Rajma'), '12Oz')).toBe('12Oz');
    expect(sizeFor(dish('a', 'Rajma', { portions: ['8Oz', '16Oz'] }), '12Oz')).toBe('8Oz');
    expect(sizeFor(dish('a', 'Rajma', { portions: ['1/2Lb', '1Lb'] }), '12Oz')).toBe('1/2Lb');
    expect(sizeFor(dish('a', 'Rajma'), undefined)).toBe('8Oz');
    expect(sizeFor(dish('a', 'Samosa', { itemType: 'simple', portions: [] }), '12Oz')).toBe('');
  });
});

describe('suggestSlot', () => {
  const combos = [vegCombo('vt', 'Thursday', 'kale', 'bhindi'), nonVegCombo('nf', 'Friday', 'chk')];
  it('uses the combo section the dish already sits in', () => {
    expect(suggestSlot(dish('kale', 'Kale Chane'), combos)).toBe('veg_curry');
    expect(suggestSlot(dish('bhindi', 'Bhindi Masala'), combos)).toBe('vegetable');
    expect(suggestSlot(dish('chk', 'Butter Chicken', { veg: false }), combos)).toBe('nonveg');
  });
  it('guesses from the name otherwise, and keeps sides and sweets out', () => {
    expect(suggestSlot(dish('r', 'Rajma'), combos)).toBe('veg_curry');
    expect(suggestSlot(dish('a', 'Aloo Gobi'), combos)).toBe('vegetable');
    expect(suggestSlot(dish('m', 'Chicken Tikka Masala', { veg: false }), combos)).toBe('nonveg');
    expect(suggestSlot(dish('g', 'Gajar Ka Halwa'), combos)).toBe('none');
    expect(suggestSlot(dish('j', 'Jeera Rice'), combos)).toBe('none');
    expect(suggestSlot(dish('c', 'Chapati', { itemType: 'simple' }), combos)).toBe('none');
    expect(suggestSlot(dish('v', 'Veg Combo (Our Bestseller for Thursday)', { itemType: 'combo' }), combos)).toBe('none');
  });
});

describe('planComboChanges', () => {
  const dishes = new Map<string, SlotDish>([
    ['rajma', dish('rajma', 'Rajma', { comboSlot: 'veg_curry' })],
    ['dal', dish('dal', 'Dal Makhani', { comboSlot: 'veg_curry' })],
    ['kathal', dish('kathal', 'Kathal', { comboSlot: 'vegetable' })],
    ['chk2', dish('chk2', 'Chicken Curry', { veg: false, comboSlot: 'nonveg' })],
    ['halwa', dish('halwa', 'Gajar Ka Halwa', { comboSlot: 'none' })],
    ['unset', dish('unset', 'Methi Aloo')],
  ]);
  const combos = [vegCombo('vt', 'Thursday', 'kale', 'bhindi'), nonVegCombo('nt', 'Thursday', 'chk'), vegCombo('vf', 'Friday', 'kale', 'bhindi')];
  const thu = '2026-12-10';

  it('first curry replaces and is pre-selected, the second becomes a choice; sizes kept; staples untouched', () => {
    const plan = planComboChanges([{ date: thu, itemIds: ['rajma', 'dal', 'kathal', 'halwa', 'unset'] }], dishes, combos, [], '2026-12-01');
    expect(plan.map((c) => `${c.comboId}:${c.sectionTitle}`)).toEqual(['vt:Veg Curry of the Day', 'vt:Vegetable of the Day']);
    const curry = plan[0].after;
    expect(curry.map((o) => [o.item, o.portion, o.isDefault])).toEqual([['rajma', '12Oz', true], ['dal', '12Oz', false]]);
    expect(plan[1].after.map((o) => [o.item, o.portion])).toEqual([['kathal', '8Oz']]);
  });

  it('a non-veg dish replaces the Non-Veg Combo dish of that weekday only', () => {
    const plan = planComboChanges([{ date: thu, itemIds: ['chk2'] }], dishes, combos, [], '2026-12-01');
    expect(plan).toHaveLength(1);
    expect(plan[0].comboId).toBe('nt');
    expect(plan[0].after[0]).toMatchObject({ item: 'chk2', portion: '12Oz', isDefault: true });
  });

  it('a slot with no dish that day, unset and none items, and an unchanged combo change nothing', () => {
    expect(planComboChanges([{ date: thu, itemIds: ['halwa', 'unset'] }], dishes, combos, [], '2026-12-01')).toEqual([]);
    const same = [vegCombo('vt', 'Thursday', 'rajma', 'kathal')];
    same[0].sections![0].selectedItems[0].item = 'rajma';
    expect(planComboChanges([{ date: thu, itemIds: ['rajma', 'kathal'] }], dishes, same, [], '2026-12-01')).toEqual([]);
  });

  it('warns when an earlier day of the same weekday is still open', () => {
    const plan = planComboChanges([{ date: thu, itemIds: ['rajma'] }], dishes, combos, ['2026-12-03', '2026-12-04'], '2026-12-01');
    expect(plan[0].openEarlier).toBe('2026-12-03');
    const later = planComboChanges([{ date: thu, itemIds: ['rajma'] }], dishes, combos, ['2026-12-03'], '2026-12-05');
    expect(later[0].openEarlier).toBeUndefined();
  });

  it('per combo open days: no warning when that combo is not on an open earlier day', () => {
    const open = (id: string) => (id === 'nt' ? ['2026-12-03'] : []);
    const plan = planComboChanges([{ date: thu, itemIds: ['rajma', 'chk2'] }], dishes, combos, open, '2026-12-01');
    expect(plan.find((c) => c.comboId === 'vt')?.openEarlier).toBeUndefined();
    expect(plan.find((c) => c.comboId === 'nt')?.openEarlier).toBe('2026-12-03');
  });

  it('puts the day\'s combos on the menu when a dish fills one of their slots, changed or not', () => {
    const fri = '2026-12-11';
    const p = planComboPlacements([{ date: thu, itemIds: ['rajma', 'halwa'] }, { date: fri, itemIds: ['chk2', 'kathal'] }], dishes, combos);
    // Thursday: veg curry -> Veg Combo only; Friday: the vegetable -> Friday Veg Combo (there is no Friday Non-Veg Combo here)
    expect(p.map((x) => x.key)).toEqual([`${thu}:vt`, `${fri}:vf`]);
    const same = [vegCombo('vt', 'Thursday', 'rajma', 'kathal')];
    expect(planComboPlacements([{ date: thu, itemIds: ['rajma'] }], dishes, same).map((x) => x.comboId)).toEqual(['vt']);
    expect(planComboPlacements([{ date: thu, itemIds: ['halwa', 'unset'] }], dishes, combos)).toEqual([]);
    const off = [{ ...vegCombo('vt', 'Thursday', 'kale', 'bhindi'), available: false }];
    expect(planComboPlacements([{ date: thu, itemIds: ['rajma'] }], dishes, off)).toEqual([]);
  });

  it('two imported days on the same weekday: the later day wins', () => {
    const plan = planComboChanges([{ date: '2026-12-03', itemIds: ['dal'] }, { date: thu, itemIds: ['rajma'] }], dishes, combos, [], '2026-12-01');
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ date: thu });
    expect(plan[0].after[0].item).toBe('rajma');
  });

  it('skips unavailable combos and labels', () => {
    const off = combos.map((c) => ({ ...c, available: false }));
    expect(planComboChanges([{ date: thu, itemIds: ['rajma'] }], dishes, off, [], '2026-12-01')).toEqual([]);
    expect(comboSlotLabel('veg_curry')).toBe('Veg curry');
    expect(comboSlotLabel(undefined)).toBe('Not set');
  });
});
