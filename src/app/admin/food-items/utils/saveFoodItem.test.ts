import { describe, expect, it } from 'vitest';
import { buildFoodItemSavePayload } from './saveFoodItem';

describe('buildFoodItemSavePayload', () => {
  it('portions: no single price, prices cleaned', () => {
    const p = buildFoodItemSavePayload({ itemType: 'portions', price: 9, portionPrices: ['8', -1, 'x'], comboSlot: 'vegetable' }, 'u', 'p');
    expect(p.price).toBeUndefined();
    expect(p.portionPrices).toEqual([8, 0, 0]);
    expect(p).toMatchObject({ url: 'u', public_id: 'p', comboSlot: 'vegetable' });
  });
  it('simple: price cleaned, other fields kept', () => {
    expect(buildFoodItemSavePayload({ itemType: 'simple', price: '5.5', comboSlot: null }, '', '')).toMatchObject({ price: 5.5, comboSlot: null });
    expect(buildFoodItemSavePayload({ itemType: 'simple', price: -3 }, '', '').price).toBe(0);
  });
});
