/**
 * Purchase Planner: prices the team writes down for what they buy (Item, Vendor, Price; the date is recorded by itself).
 * Every entry is kept as history; the views use the NEWEST price of each item at each vendor.
 * Names are matched without caring about capitals or extra spaces ("Paneer 5lb" = "paneer  5LB").
 */

export interface PurchaseEntry {
  id: string;
  item: string;
  vendor: string;
  price: number;
  /** ISO time the entry was saved */
  recordedAt: string;
  /** what the price is for, as written: "1Lb", "5 Lb bag" (optional) */
  unit?: string;
  /** price of a whole case (optional) and what a case holds, as written: "12Lb" */
  casePrice?: number;
  caseSize?: string;
}

/** One item at one vendor: its newest price and how many prices were written for that pair. */
export interface LatestPrice {
  /** the newest entry (what Edit changes) */
  id: string;
  unit?: string;
  casePrice?: number;
  caseSize?: string;
  item: string;
  vendor: string;
  price: number;
  recordedAt: string;
  entries: number;
}

export const NAME_MAX = 80;
export const PRICE_MAX = 100000;

export const cleanName = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();
export const nameKey = (v: unknown): string => cleanName(v).toLowerCase();

/** A price typed by an admin: a positive number up to 100,000 with at most 2 decimals, or null. Accepts "$1,234.50". */
export function parsePrice(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const text = typeof v === 'number' ? String(v) : String(v).replace(/[$,\s]/g, '');
  if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0 || n > PRICE_MAX) return null;
  return Math.round(n * 100) / 100;
}

const extras = (e: PurchaseEntry) => ({ id: e.id, unit: e.unit, casePrice: e.casePrice, caseSize: e.caseSize });

export const UNIT_MAX = 20;

/** The optional case price: empty -> null (none), a good price -> the number, anything else -> undefined (a mistake). */
export function parseOptionalPrice(v: unknown): number | null | undefined {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const p = parsePrice(v);
  return p === null ? undefined : p;
}

/** "$5.00" or "$5.00 / 1Lb" when the unit is written. */
export const priceWithUnit = (p: { price: number; unit?: string }): string => `${formatMoney(p.price)}${p.unit ? ` / ${p.unit}` : ''}`;

/** "Case $55.00 (12Lb)" - empty when no case price was written. */
export const caseText = (p: { casePrice?: number; caseSize?: string }): string =>
  p.casePrice ? `Case ${formatMoney(p.casePrice)}${p.caseSize ? ` (${p.caseSize})` : ''}` : '';

/** The newest price of every item at every vendor (same time: the later entry in the list wins). */
export function latestPrices(entries: PurchaseEntry[]): LatestPrice[] {
  const map = new Map<string, LatestPrice>();
  for (const e of entries) {
    const key = `${nameKey(e.item)}\u0000${nameKey(e.vendor)}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...extras(e), item: cleanName(e.item), vendor: cleanName(e.vendor), price: e.price, recordedAt: e.recordedAt, entries: 1 });
    } else if (e.recordedAt >= prev.recordedAt) {
      map.set(key, { ...extras(e), item: cleanName(e.item), vendor: cleanName(e.vendor), price: e.price, recordedAt: e.recordedAt, entries: prev.entries + 1 });
    } else {
      map.set(key, { ...prev, entries: prev.entries + 1 });
    }
  }
  return [...map.values()];
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
const cheapestFirst = (a: LatestPrice, b: LatestPrice) => a.price - b.price || byName(a.vendor, b.vendor);

/** Distinct names (newest spelling wins), sorted A-Z. */
export function distinctNames(entries: PurchaseEntry[], field: 'item' | 'vendor'): string[] {
  const map = new Map<string, { name: string; at: string }>();
  for (const e of entries) {
    const k = nameKey(e[field]);
    const prev = map.get(k);
    if (!prev || e.recordedAt >= prev.at) map.set(k, { name: cleanName(e[field]), at: e.recordedAt });
  }
  return [...map.values()].map((v) => v.name).sort(byName);
}

/** View 1: one item across every vendor, cheapest first. */
export function itemAcrossVendors(latest: LatestPrice[], item: string): LatestPrice[] {
  const k = nameKey(item);
  return latest.filter((p) => nameKey(p.item) === k).sort(cheapestFirst);
}

/** Every item with its lowest current price and who has it (the overview when no item is chosen). */
export function lowestPerItem(latest: LatestPrice[]): { item: string; lowest: LatestPrice; vendors: number }[] {
  const groups = new Map<string, LatestPrice[]>();
  for (const p of latest) groups.set(nameKey(p.item), [...(groups.get(nameKey(p.item)) ?? []), p]);
  return [...groups.values()]
    .map((list) => {
      const sorted = [...list].sort(cheapestFirst);
      return { item: sorted[0].item, lowest: sorted[0], vendors: sorted.length };
    })
    .sort((a, b) => byName(a.item, b.item));
}

/** View 2: every item a vendor supplies with its price, A-Z. */
export function vendorItems(latest: LatestPrice[], vendor: string): LatestPrice[] {
  const k = nameKey(vendor);
  return latest.filter((p) => nameKey(p.vendor) === k).sort((a, b) => byName(a.item, b.item));
}

export interface VendorComparisonRow {
  item: string;
  /** This vendor's newest price */
  mine: LatestPrice;
  /** The other vendors' newest prices for the same item, cheapest first */
  others: LatestPrice[];
  /** Cheapest other vendor, if any */
  bestOther: LatestPrice | null;
  /** mine - bestOther (positive = this vendor costs more); null when nobody else sells it */
  difference: number | null;
  /** 'cheapest' (lowest or tied), 'pricier' or 'only' (no other vendor has a price) */
  standing: 'cheapest' | 'pricier' | 'only';
}

/** View 3: every item a vendor supplies, next to what the other vendors charge for it. */
export function vendorComparison(latest: LatestPrice[], vendor: string): VendorComparisonRow[] {
  const k = nameKey(vendor);
  return vendorItems(latest, vendor).map((mine) => {
    const others = itemAcrossVendors(latest, mine.item).filter((p) => nameKey(p.vendor) !== k);
    const bestOther = others[0] ?? null;
    const difference = bestOther ? Math.round((mine.price - bestOther.price) * 100) / 100 : null;
    const standing: VendorComparisonRow['standing'] = difference === null ? 'only' : difference <= 0 ? 'cheapest' : 'pricier';
    return { item: mine.item, mine, others, bestOther, difference, standing };
  });
}

/** Every entry of one item (optionally at one vendor), newest first: the price history. */
export function historyOf(entries: PurchaseEntry[], item: string, vendor?: string): PurchaseEntry[] {
  const ik = nameKey(item);
  const vk = vendor ? nameKey(vendor) : null;
  return entries
    .filter((e) => nameKey(e.item) === ik && (vk === null || nameKey(e.vendor) === vk))
    .sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : 0));
}

export const formatMoney = (n: number): string => `$${n.toFixed(2)}`;
