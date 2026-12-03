/**
 * Upsell: a yes/no mark on a food item. Items marked Yes are suggested to customers on the "Before you check out" screen
 * (website and mobile app) when they are not already in the cart and can be ordered for one of the cart's days.
 * An item with no mark counts as No.
 */
export const isUpsell = (value: unknown): boolean => value === true;

export const upsellLabel = (value: unknown): 'Yes' | 'No' => (isUpsell(value) ? 'Yes' : 'No');

/** The list filter on the Food Items page. */
export type UpsellFilter = 'all' | 'yes' | 'no';

export const isUpsellFilter = (value: unknown): value is UpsellFilter => value === 'all' || value === 'yes' || value === 'no';
