import { describe, expect, it } from 'vitest';
import { caseText, distinctNames, historyOf, itemAcrossVendors, latestPrices, lowestPerItem, parseOptionalPrice, parsePrice, priceWithUnit, vendorComparison, vendorItems, type PurchaseEntry } from './purchasePlanner';

const e = (id: string, item: string, vendor: string, price: number, day: string): PurchaseEntry => ({ id, item, vendor, price, recordedAt: `2026-12-${day}T10:00:00.000Z` });
const entries: PurchaseEntry[] = [
  e('1', 'Paneer 5lb', 'Patel Brothers', 22, '01'),
  e('2', 'paneer  5LB', 'Patel Brothers', 20, '03'), // newer, same pair, other spelling
  e('3', 'Paneer 5lb', 'Costco', 18.5, '02'),
  e('4', 'Paneer 5lb', 'Restaurant Depot', 21, '02'),
  e('5', 'Onions 25lb', 'Costco', 14, '01'),
  e('6', 'Onions 25lb', 'Patel Brothers', 12, '01'),
  e('7', 'Ghee 1gal', 'Patel Brothers', 40, '01'),
];

describe('parsePrice', () => {
  it('accepts money text and rejects junk', () => {
    expect(parsePrice('4.5')).toBe(4.5);
    expect(parsePrice('$1,234.56')).toBe(1234.56);
    expect(parsePrice(12)).toBe(12);
    expect(parsePrice('.99')).toBe(0.99);
    for (const bad of ['', '0', '-3', 'abc', '1.234', '100001', '1e3', null, undefined]) expect(parsePrice(bad)).toBeNull();
  });
});

describe('latestPrices', () => {
  const latest = latestPrices(entries);
  it('keeps one newest price per item and vendor, ignoring capitals and spaces', () => {
    expect(latest).toHaveLength(6);
    const pb = latest.find((p) => p.vendor === 'Patel Brothers' && p.item.toLowerCase().startsWith('paneer'))!;
    expect(pb.price).toBe(20);
    expect(pb.entries).toBe(2);
  });
  it('an older entry listed later does not replace a newer price', () => {
    const out = latestPrices([e('a', 'X', 'V', 5, '05'), e('b', 'X', 'V', 9, '01')]);
    expect(out[0].price).toBe(5);
    expect(out[0].entries).toBe(2);
  });
});

describe('views', () => {
  const latest = latestPrices(entries);
  it('item across vendors, cheapest first', () => {
    expect(itemAcrossVendors(latest, 'PANEER 5lb').map((p) => [p.vendor, p.price])).toEqual([['Costco', 18.5], ['Patel Brothers', 20], ['Restaurant Depot', 21]]);
  });
  it('vendor items A-Z', () => {
    expect(vendorItems(latest, 'patel brothers').map((p) => p.item)).toEqual(['Ghee 1gal', 'Onions 25lb', 'paneer 5LB']);
  });
  it('vendor comparison', () => {
    const rows = vendorComparison(latest, 'Patel Brothers');
    const byItem = Object.fromEntries(rows.map((r) => [r.item.toLowerCase(), r]));
    expect(byItem['ghee 1gal'].standing).toBe('only');
    expect(byItem['ghee 1gal'].difference).toBeNull();
    expect(byItem['onions 25lb'].standing).toBe('cheapest');
    expect(byItem['onions 25lb'].difference).toBe(-2);
    expect(byItem['paneer 5lb'].standing).toBe('pricier');
    expect(byItem['paneer 5lb'].difference).toBe(1.5);
    expect(byItem['paneer 5lb'].bestOther?.vendor).toBe('Costco');
    expect(byItem['paneer 5lb'].others.map((o) => o.vendor)).toEqual(['Costco', 'Restaurant Depot']);
  });
  it('a tie counts as cheapest', () => {
    const rows = vendorComparison(latestPrices([e('a', 'X', 'A', 5, '01'), e('b', 'X', 'B', 5, '01')]), 'A');
    expect(rows[0].standing).toBe('cheapest');
    expect(rows[0].difference).toBe(0);
  });
  it('lowest per item and distinct names', () => {
    expect(lowestPerItem(latest).map((r) => [r.item.toLowerCase(), r.lowest.vendor, r.vendors])).toEqual([['ghee 1gal', 'Patel Brothers', 1], ['onions 25lb', 'Patel Brothers', 2], ['paneer 5lb', 'Costco', 3]]);
    expect(distinctNames(entries, 'vendor')).toEqual(['Costco', 'Patel Brothers', 'Restaurant Depot']);
    expect(distinctNames(entries, 'item')).toContain('paneer 5LB');
  });
  it('history newest first, optionally one vendor', () => {
    expect(historyOf(entries, 'paneer 5lb').map((h) => h.id)).toEqual(['2', '3', '4', '1']);
    expect(historyOf(entries, 'paneer 5lb', 'PATEL BROTHERS').map((h) => h.id)).toEqual(['2', '1']);
  });
  it('unit and case price carry to the newest entry', () => {
    const withCase: PurchaseEntry = { ...e('9', 'Besan Ladoo', 'Costco', 5, '05'), unit: '1Lb', casePrice: 55, caseSize: '12Lb' };
    const row = latestPrices([e('8', 'Besan Ladoo', 'Costco', 6, '01'), withCase])[0];
    expect([row.id, row.unit, row.casePrice, row.caseSize]).toEqual(['9', '1Lb', 55, '12Lb']);
    expect(priceWithUnit(row)).toBe('$5.00 / 1Lb');
    expect(caseText(row)).toBe('Case $55.00 (12Lb)');
    expect(priceWithUnit({ price: 5 })).toBe('$5.00');
    expect(caseText({})).toBe('');
    expect(caseText({ casePrice: 40 })).toBe('Case $40.00');
  });
  it('optional case price: empty is none, a bad one is a mistake', () => {
    expect(parseOptionalPrice('')).toBeNull();
    expect(parseOptionalPrice('  ')).toBeNull();
    expect(parseOptionalPrice('$55')).toBe(55);
    expect(parseOptionalPrice('abc')).toBeUndefined();
    expect(parseOptionalPrice('0')).toBeUndefined();
  });
});
