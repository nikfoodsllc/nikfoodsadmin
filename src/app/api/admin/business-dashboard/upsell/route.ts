import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { pacificDayStart } from '@/utils/abandonedCheckouts';
import { addDays, pacificDayOf } from '@/utils/kitchenDashboard';
import { validateDashboardRange, type DayRange } from '@/utils/businessDashboard';
import { buildUpsellReport, type UpsellOrderInput } from '@/utils/upsellReport';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/admin/business-dashboard/upsell?from=&to=
 * Items customers added on the checkout upsell screen, against all paid orders placed on those Pacific days (the same orders as the
 * Dashboard's sales: paid, or refunded later). Admins only. Reads the customer's name (for the report) and nothing else personal.
 */
export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const range: DayRange = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
  const problem = validateDashboardRange(range);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  try {
    const result = await db.read<{ orderId?: string; createdAt?: Date; subtotal?: number; paymentStatus?: string; customerInfo?: { name?: string }; items?: UpsellOrderInput['items'] }>(
      'orders',
      { paymentStatus: { $in: ['paid', 'refunded'] }, createdAt: { $gte: pacificDayStart(range.from), $lt: pacificDayStart(addDays(range.to, 1)) } } as never,
      {
        projection: {
          orderId: 1, createdAt: 1, subtotal: 1, paymentStatus: 1, 'customerInfo.name': 1,
          'items.items.food.name': 1, 'items.items.quantity': 1, 'items.items.price': 1, 'items.items.addedFrom': 1,
        },
      }
    );
    if (!result.success) throw new Error(result.error || 'Could not read the orders');
    const orders: UpsellOrderInput[] = [];
    for (const o of result.data ?? []) {
      const day = pacificDayOf(o.createdAt);
      if (!day) continue;
      orders.push({ orderId: o.orderId, day, customerName: o.customerInfo?.name, subtotal: o.subtotal, paymentStatus: o.paymentStatus, items: o.items });
    }
    return NextResponse.json({ data: { range, ...buildUpsellReport(orders) } });
  } catch (error) {
    console.error('Error in GET /api/admin/business-dashboard/upsell:', error);
    return NextResponse.json({ error: 'Could not build the upsell report. Please try again.' }, { status: 500 });
  }
}
