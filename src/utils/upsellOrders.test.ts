import { describe, expect, it } from 'vitest';
import { isUpsellLine, upsellOrdersFilterFor } from './upsellOrders';

describe('upsell order items', () => {
  it('marks only items added from the upsell screen', () => {
    expect(isUpsellLine({ addedFrom: 'upsell' })).toBe(true);
    expect(isUpsellLine({})).toBe(false);
    expect(isUpsellLine({ addedFrom: 'menu' })).toBe(false);
    expect(isUpsellLine(null)).toBe(false);
  });
  it('filters the Orders list', () => {
    expect(upsellOrdersFilterFor('yes')).toEqual({ 'items.items.addedFrom': 'upsell' });
    expect(upsellOrdersFilterFor('no')).toEqual({ 'items.items.addedFrom': { $ne: 'upsell' } });
    expect(upsellOrdersFilterFor('all')).toBeNull();
    expect(upsellOrdersFilterFor('$where')).toBeNull();
    expect(upsellOrdersFilterFor(undefined)).toBeNull();
  });
});
