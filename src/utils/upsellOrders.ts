/**
 * Order items the customer added on the checkout "Room for one more?" screen carry addedFrom: 'upsell' (saved by the website and app).
 * The admin shows them with an "Added from upsell" chip, and the Orders list can be filtered to orders that have (or lack) one.
 */
export const isUpsellLine = (item: { addedFrom?: unknown } | null | undefined): boolean => item?.addedFrom === 'upsell';

/** Orders list filter: yes = at least one item added from the upsell screen, no = none; anything else = no filter. */
export function upsellOrdersFilterFor(value: string | null | undefined): Record<string, unknown> | null {
  if (value === 'yes') return { 'items.items.addedFrom': 'upsell' };
  if (value === 'no') return { 'items.items.addedFrom': { $ne: 'upsell' } };
  return null;
}
