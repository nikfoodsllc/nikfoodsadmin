import { describe, expect, it } from 'vitest';
import { comboExtras, comboFamilyKey, comboPartIds, type FamilyItem } from './comboFamily';
import { matchLine } from './menuImport';

const part = (id: string, name: string, extra: Partial<FamilyItem> = {}): FamilyItem => ({ _id: id, name, itemType: 'simple', ...extra });
const combo = (id: string, name: string, parts: string[], extra: Partial<FamilyItem> = {}): FamilyItem => ({
  _id: id,
  name,
  itemType: 'combo',
  sections: parts.map((p, i) => ({ selectedItems: [{ item: p }], title: `S${i}` })) as FamilyItem['sections'],
  ...extra,
});

const items: FamilyItem[] = [
  part('chole', 'Dilli Wale Chole', { itemType: 'portions' }),
  part('bhature', 'Bhature (2Pc)'),
  combo('cb12', 'Chole Bhature Combo (12Oz + 2 Bhature)', ['chole', 'bhature']),
  combo('cb16', 'Chole Bhature Combo (16Oz + 4 Bhature)', ['chole', 'bhature']),
  part('old12', 'DECOMM_Chole Bhature Combo (12Oz + 2 Bhature)', { available: true }),
  combo('oldc', 'DECOMM_Chole Bhature Combo (16Oz + 4 Bhature)', ['chole', 'bhature']),
  part('saag', 'Sarson Ka Saag', { itemType: 'portions' }),
  part('makki', 'Makki Roti (2Pc)'),
  combo('ss12', 'Sarson Ka Saag 12Oz n 2 Makki Roti Combo', ['saag', 'makki']),
  combo('ss16', 'Sarson Ka Saag 16Oz n 4 Makki Roti Combo', ['saag', 'makki']),
  part('aloo', 'Raseele Aloo Ki Sabzi', { itemType: 'portions' }),
  part('poori', 'Poori (2Pc)', { available: false }),
  combo('pa16', 'Dilli Wale Poori Aloo 16Oz n 6Poori', ['aloo', 'poori']),
  combo('pa12', 'Dilli Wale Poori Aloo 12Oz n 4 Poori', ['aloo', 'poori']),
  combo('pa-off', 'Dilli Wale Poori Aloo 20Oz n 8 Poori', ['aloo'], { available: false }),
  part('rajma', 'Rajma', { itemType: 'portions' }),
  part('chapati', 'Chapati'),
  combo('vegthu', 'Veg Combo (Our Bestseller for Thursday)', ['rajma', 'chapati']),
];

describe('comboFamilyKey', () => {
  it('drops sizes and counts so every size shares one key', () => {
    expect(comboFamilyKey('Chole Bhature Combo (12Oz + 2 Bhature)')).toBe('chole bhature combo');
    expect(comboFamilyKey('Chole Bhature Combo (16Oz + 4 Bhature)')).toBe('chole bhature combo');
    expect(comboFamilyKey('Dilli Wale Poori Aloo 16Oz n 6Poori')).toBe(comboFamilyKey('Dilli Wale Poori Aloo 12Oz n 4 Poori'));
    expect(comboFamilyKey("Matar Ki Chaat 16Oz and 4 Kulcha's")).toBe(comboFamilyKey("Matar Ki Chaat 12Oz and 2 Kulcha's"));
    expect(comboFamilyKey('Idli Sambhar 12Oz 4Pcs')).toBe(comboFamilyKey('Idli Sambhar 16Oz 6Pcs'));
  });
});

describe('comboExtras', () => {
  it('a combo brings its other sizes, then the parts', () => {
    expect(comboExtras('cb12', items)).toEqual(['cb16', 'chole', 'bhature']);
    expect(comboExtras('cb16', items)).toEqual(['cb12', 'chole', 'bhature']);
    expect(comboExtras('ss16', items)).toEqual(['ss12', 'saag', 'makki']);
  });
  it('never adds retired or unavailable items', () => {
    expect(comboExtras('pa12', items)).toEqual(['pa16', 'aloo']);
    expect(comboExtras('cb12', items)).not.toContain('oldc');
  });
  it('plain dishes and the daily Veg / Non-Veg Combos bring nothing', () => {
    expect(comboExtras('chole', items)).toEqual([]);
    expect(comboExtras('vegthu', items)).toEqual([]);
    expect(comboExtras('missing', items)).toEqual([]);
  });
});

describe('matchLine and retired items', () => {
  it('a live item beats its DECOMM_ twin', () => {
    const m = matchLine('chole bhature', items);
    expect(m.itemId).toBe('cb12');
    expect(m.options.slice(0, 2).map((o) => o._id)).toEqual(['cb12', 'cb16']);
  });
  it('typing decomm still finds a retired item', () => {
    expect(matchLine('DECOMM_Chole Bhature Combo (12Oz + 2 Bhature)', items).itemId).toBe('old12');
  });
});

describe('comboPartIds', () => {
  it('lists every choice once, nothing for plain dishes', () => {
    expect(comboPartIds(items.find((i) => i._id === 'cb12'))).toEqual(['chole', 'bhature']);
    expect(comboPartIds(items.find((i) => i._id === 'chole'))).toEqual([]);
    expect(comboPartIds(undefined)).toEqual([]);
  });
});
