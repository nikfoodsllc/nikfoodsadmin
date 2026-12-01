import { describe, expect, it } from 'vitest';
import { applyMenuImport, pickerMatches, weekdayIn, dateForDay, matchLine, nameScore, parseHeading, parseMenuText } from './menuImport';

const NAMES = [
  'Rajma', 'Langar Wali Daal', 'Methi Malai Matar Paneer', 'Punjabi Kathal (Jackfruit)', 'Saag wala Murgh', 'Butter Chicken',
  'Jeera Rice', 'Quinoa Rice', 'Chapati', 'Cabbage Matar', 'Methi Aloo', 'Raseele Aloo Ki Sabzi', 'Bhuna Masala Meat',
  'Veg Combo (Best Seller for Wednesday)', 'Non-Veg Combo (Our Bestseller for Friday)', 'Ragda Pattice', 'Mint Raita',
  'Spl. Gulab Jamun (2Pcs.)', 'Veg Combo (Our Bestseller for Thursday)', 'Spl. Milk Cake', 'Kale Chane Ka Salad (16Oz)', 'Chole Masala :: Fresh Ground  (100Gms)', 'Gajar Ka Halwa',
];
const ITEMS = NAMES.map((name, i) => ({ _id: `id${i}`, name }));
const idOf = (name: string) => ITEMS.find((i) => i.name === name)!._id;

describe('parseHeading', () => {
  it('weekday alone, with (mm/dd), short forms, filler words', () => {
    expect(parseHeading('Wednesday')).toEqual({ weekday: 3, heading: 'Wednesday' });
    expect(parseHeading('Wednesday (12/03)')).toMatchObject({ weekday: 3, month: 12, day: 3 });
    expect(parseHeading('thurs 12/4:')).toMatchObject({ weekday: 4, month: 12, day: 4 });
    expect(parseHeading('FRIDAY - 12/5/2026 menu')).toMatchObject({ weekday: 5, month: 12, day: 5 });
    expect(parseHeading('**Tue**')).toMatchObject({ weekday: 2 });
  });
  it('item lines are not headings', () => {
    expect(parseHeading('Rajma')).toBeNull();
    expect(parseHeading('Friday Special Thali Box')).toBeNull();
    expect(parseHeading('Wednesday (13/40)')).toBeNull();
  });
});

describe('parseMenuText', () => {
  it('splits days, cleans bullets/numbers/emoji/prices, keeps orphans, merges a repeated day', () => {
    const r = parseMenuText('Specials\n\nWednesday (12/03)\n- Rajma\n2. Jeera rice $12\n🌶️ Butter chicken\n\n\nThursday\n• Chapati\nWednesday (12/03)\nMint raita');
    expect(r.orphanLines).toEqual(['Specials']);
    expect(r.days).toHaveLength(2);
    expect(r.days[0]).toMatchObject({ weekday: 3, month: 12, day: 3, lines: ['Rajma', 'Jeera rice', 'Butter chicken', 'Mint raita'] });
    expect(r.days[1]).toMatchObject({ weekday: 4, lines: ['Chapati'] });
  });
});

describe('dateForDay', () => {
  const open = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-09', '2026-12-10'];
  it('weekday only: first open day after today', () => {
    expect(dateForDay({ weekday: 3 }, open, '2026-11-30')).toEqual({ date: '2026-12-02' });
    expect(dateForDay({ weekday: 3 }, open, '2026-12-02')).toEqual({ date: '2026-12-09' });
    expect(dateForDay({ weekday: 1 }, open, '2026-11-30').date).toBe('');
  });
  it('with a date: that date, nearest year, warnings', () => {
    expect(dateForDay({ weekday: 3, month: 12, day: 2 }, open, '2026-11-30')).toEqual({ date: '2026-12-02' });
    expect(dateForDay({ weekday: 5, month: 1, day: 8 }, open, '2026-12-30').date).toBe('2027-01-08');
    expect(dateForDay({ weekday: 4, month: 12, day: 2 }, open, '2026-11-30').warning).toMatch(/Wednesday, not a Thursday/);
    expect(dateForDay({ weekday: 6, month: 12, day: 5 }, open, '2026-11-30').warning).toMatch(/not switched on/);
    expect(dateForDay({ weekday: 1, month: 2, day: 30 }, open, '2026-11-30').date).toBe('');
  });
});

describe('matching', () => {
  const cases: Array<[string, string]> = [
    ['rajma', 'Rajma'],
    ['Langar wali dal', 'Langar Wali Daal'],
    ['methi malai mattar paneer', 'Methi Malai Matar Paneer'],
    ['Kathal', 'Punjabi Kathal (Jackfruit)'],
    ['saag murg', 'Saag wala Murgh'],
    ['butter chiken', 'Butter Chicken'],
    ['jeera rice', 'Jeera Rice'],
    ['quinoa', 'Quinoa Rice'],
    ['chapatti', 'Chapati'],
    ['cabbage mattar', 'Cabbage Matar'],
    ['Veg combo', 'Veg Combo (Best Seller for Wednesday)'],
    ['nonveg combo', 'Non-Veg Combo (Our Bestseller for Friday)'],
    ['special gulab jamun', 'Spl. Gulab Jamun (2Pcs.)'],
    ['gajar halwa', 'Gajar Ka Halwa'],
    ['kale chane salad', 'Kale Chane Ka Salad (16Oz)'],
  ];
  it.each(cases)('%s -> %s', (typed, expected) => {
    const m = matchLine(typed, ITEMS);
    expect(m.itemId).toBe(idOf(expected));
    expect(m.level).not.toBe('none');
  });
  it('exact names are sure; unknown lines match nothing', () => {
    expect(matchLine('Butter Chicken', ITEMS).level).toBe('sure');
    expect(matchLine('Rajma', ITEMS).level).toBe('sure');
    expect(matchLine('Pav Bhaji', ITEMS)).toMatchObject({ itemId: null, level: 'none' });
    expect(matchLine('Pizza', ITEMS).itemId).toBeNull();
  });
  it('a near tie between two items asks to check', () => {
    expect(matchLine('rice', ITEMS).level).toBe('check');
  });
  it('items of the category win a tie', () => {
    const m = matchLine('rice', ITEMS, new Set([idOf('Quinoa Rice')]));
    expect(m.itemId).toBe(idOf('Quinoa Rice'));
  });
  it('scores are 0..1', () => {
    expect(nameScore('', 'x')).toBe(0);
    expect(nameScore('Rajma', 'Rajma')).toBe(1);
  });
});

describe('applyMenuImport', () => {
  const value = [
    { day: '2026-12-02', items: ['a', 'lock', 'b'] },
    { day: '2026-12-03', items: ['c'] },
  ];
  it('replace keeps locked rows first, then pasted order; other days untouched', () => {
    const r = applyMenuImport(value, [{ date: '2026-12-02', itemIds: ['x', 'b', 'x'] }], 'replace', new Set(['lock']));
    expect(r.find((d) => d.day === '2026-12-02')!.items).toEqual(['lock', 'x', 'b']);
    expect(r.find((d) => d.day === '2026-12-03')!.items).toEqual(['c']);
    expect(value[0].items).toEqual(['a', 'lock', 'b']);
  });
  it('add appends new ones; creates a missing day; skips empty dates', () => {
    const r = applyMenuImport(value, [{ date: '2026-12-03', itemIds: ['c', 'd'] }, { date: '2026-12-04', itemIds: ['e'] }, { date: '', itemIds: ['z'] }], 'add', new Set());
    expect(r.find((d) => d.day === '2026-12-03')!.items).toEqual(['c', 'd']);
    expect(r.find((d) => d.day === '2026-12-04')!.items).toEqual(['e']);
    expect(r).toHaveLength(3);
  });
});

describe('weekday hint and picker', () => {
  it('a combo line under a day picks the combo named for that day', () => {
    expect(matchLine('Veg combo', ITEMS, new Set(), 4).itemId).toBe(idOf('Veg Combo (Our Bestseller for Thursday)'));
    expect(matchLine('Veg combo', ITEMS, new Set(), 3).itemId).toBe(idOf('Veg Combo (Best Seller for Wednesday)'));
    expect(matchLine('veg combo wednesday', ITEMS, new Set(), 4).itemId).toBe(idOf('Veg Combo (Best Seller for Wednesday)'));
    expect(matchLine('Rajma', ITEMS, new Set(), 4).itemId).toBe(idOf('Rajma'));
  });
  it('weekdayIn reads full day names only', () => {
    expect(weekdayIn('Veg Combo (Our Bestseller for Thursday)')).toBe(4);
    expect(weekdayIn('Saturday Special')).toBe(6);
    expect(weekdayIn('Wedge salad')).toBeNull();
  });
  it('picker matches every word in any order', () => {
    expect(pickerMatches('Veg Combo (Our Bestseller for Thursday)', 'veg combo thursday')).toBe(true);
    expect(pickerMatches('Spl. Gulab Jamun (2Pcs.)', 'special jamun')).toBe(true);
    expect(pickerMatches('Rajma', 'raj ma x')).toBe(false);
  });
});
