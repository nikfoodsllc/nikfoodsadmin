/**
 * Which orders the kitchen, packing and delivery reports count. One definition, so the Kitchen Dashboard, the Kitchen Report and
 * the Packing Report always agree (they read through kitchenRows.ts and packingRows.ts, which use it inside `$match`).
 * Used together with `status: { $ne: 'cancelled' }`.
 *  1. paid orders,
 *  2. orders handled by hand (for example paid in person) that are already being prepared or delivered,
 *  3. orders an admin entered with "count it before it is paid" (Create Order): they count while they wait for payment.
 * A failed or refunded payment never counts.
 */
/**
 * Orders the Kitchen Dashboard, Kitchen Report, Packing and Delivery reports (and the OptimoRoute route) leave out:
 *  - an order an admin marked Delivered by hand (for example a pickup): it is finished. Orders OptimoRoute marked Delivered after
 *    the route was driven (deliveredBy 'optimoroute') stay in those reports as the day's record;
 *  - a catering order (made from a catering request, `cateringRequestId`): the team handles it separately.
 * Use inside `$match`.
 */
export const NOT_MANUALLY_DELIVERED = { $nor: [{ status: 'delivered', deliveredBy: { $ne: 'optimoroute' } }, { cateringRequestId: { $exists: true } }] };

export const COUNTED_ORDER_CLAUSES = [
  { paymentStatus: 'paid' },
  { status: { $in: ['preparing', 'ready', 'out_for_delivery', 'partially_delivered', 'delivered'] }, paymentStatus: { $nin: ['failed', 'refunded'] } },
  { countBeforePayment: true, paymentStatus: { $nin: ['failed', 'refunded'] } },
];
