import { describe, expect, it } from 'vitest';
import { buildUpsellReport } from './upsellReport';

describe('buildUpsellReport', () => {
  it('lists every upsell line and works out both ratios', () => {
    const r = buildUpsellReport([
      { orderId: 'A', day: '2026-12-08', customerName: ' Asha ', subtotal: 40, paymentStatus: 'paid', items: [{ items: [{ food: { name: 'Dal' }, quantity: 1, price: 12 }, { food: { name: 'Gulab Jamun' }, quantity: 2, price: 4.5, addedFrom: 'upsell' }] }] },
      { orderId: 'B', day: '2026-12-09', customerName: 'Ben', subtotal: 60, paymentStatus: 'refunded', items: [{ items: [{ food: { name: 'Lassi' }, quantity: 1, price: 5, addedFrom: 'upsell' }] }, { items: [{ food: { name: 'Gulab Jamun' }, quantity: 1, price: 4.5, addedFrom: 'upsell' }] }] },
      { orderId: 'C', day: '2026-12-09', subtotal: 100, paymentStatus: 'paid', items: [{ items: [{ food: { name: 'Rajma' }, quantity: 3, price: 10 }] }] },
      { orderId: 'D', day: '2026-12-09', subtotal: 0, paymentStatus: 'paid' },
    ]);
    expect(r.rows.map((x) => [x.orderId, x.item, x.quantity, x.value])).toEqual([
      ['B', 'Gulab Jamun', 1, 4.5],
      ['B', 'Lassi', 1, 5],
      ['A', 'Gulab Jamun', 2, 9],
    ]);
    expect(r.rows[2].customerName).toBe('Asha');
    expect(r.rows[0].refunded).toBe(true);
    expect(r.totals).toEqual({ orders: 4, upsellOrders: 2, orderValue: 200, upsellValue: 18.5, upsellUnits: 4, orderRatio: 0.5, valueRatio: 18.5 / 200 });
    expect(r.items).toEqual([
      { item: 'Gulab Jamun', orders: 2, quantity: 3, value: 13.5 },
      { item: 'Lassi', orders: 1, quantity: 1, value: 5 },
    ]);
  });

  it('copes with no orders', () => {
    expect(buildUpsellReport([]).totals).toEqual({ orders: 0, upsellOrders: 0, orderValue: 0, upsellValue: 0, upsellUnits: 0, orderRatio: 0, valueRatio: 0 });
  });
});
