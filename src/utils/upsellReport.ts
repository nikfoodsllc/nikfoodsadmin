import { isUpsellLine } from './upsellOrders';

/**
 * Upsell report on the Dashboard: which paid orders took an item from the checkout "Room for one more?" screen, and how that compares
 * with all paid orders of the same dates. Order value = the food subtotal (the Dashboard's gross sales), so the upsell value (item
 * price x quantity, portion and eco container included) is compared like for like.
 */
export interface UpsellOrderInput {
  orderId?: string;
  day: string;
  customerName?: string;
  subtotal?: number;
  paymentStatus?: string;
  items?: Array<{ items?: Array<{ food?: { name?: string }; name?: string; portion?: string | null; selectedPortion?: { name?: string } | null; quantity?: number; price?: number; addedFrom?: unknown }> }>;
}

export interface UpsellRow {
  orderId: string;
  day: string;
  customerName: string;
  orderGross: number;
  item: string;
  quantity: number;
  value: number;
  refunded: boolean;
}

export interface UpsellReport {
  rows: UpsellRow[];
  totals: { orders: number; upsellOrders: number; orderValue: number; upsellValue: number; upsellUnits: number; orderRatio: number; valueRatio: number };
  /** Each upsell item, most value first */
  items: Array<{ item: string; orders: number; quantity: number; value: number }>;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildUpsellReport(orders: UpsellOrderInput[]): UpsellReport {
  const rows: UpsellRow[] = [];
  let orderValue = 0;
  const upsellOrderIds = new Set<string>();
  const byItem = new Map<string, { item: string; orders: Set<string>; quantity: number; value: number }>();
  orders.forEach((o, index) => {
    const id = o.orderId || `#${index + 1}`;
    const gross = num(o.subtotal);
    orderValue += gross;
    for (const day of o.items ?? []) {
      for (const line of day.items ?? []) {
        if (!isUpsellLine(line)) continue;
        const name = (line.food?.name || line.name || 'Item').trim();
        const quantity = Math.max(0, num(line.quantity));
        const value = round2(num(line.price) * quantity);
        rows.push({ orderId: id, day: o.day, customerName: (o.customerName ?? '').trim(), orderGross: round2(gross), item: name, quantity, value, refunded: o.paymentStatus === 'refunded' });
        upsellOrderIds.add(id);
        const entry = byItem.get(name) ?? { item: name, orders: new Set<string>(), quantity: 0, value: 0 };
        entry.orders.add(id);
        entry.quantity += quantity;
        entry.value += value;
        byItem.set(name, entry);
      }
    }
  });
  rows.sort((a, b) => b.day.localeCompare(a.day) || b.orderId.localeCompare(a.orderId) || a.item.localeCompare(b.item));
  const upsellValue = round2(rows.reduce((s, r) => s + r.value, 0));
  const total = orders.length;
  return {
    rows,
    totals: {
      orders: total,
      upsellOrders: upsellOrderIds.size,
      orderValue: round2(orderValue),
      upsellValue,
      upsellUnits: rows.reduce((s, r) => s + r.quantity, 0),
      orderRatio: total ? upsellOrderIds.size / total : 0,
      valueRatio: orderValue > 0 ? upsellValue / orderValue : 0,
    },
    items: [...byItem.values()]
      .map((e) => ({ item: e.item, orders: e.orders.size, quantity: e.quantity, value: round2(e.value) }))
      .sort((a, b) => b.value - a.value || a.item.localeCompare(b.item)),
  };
}
