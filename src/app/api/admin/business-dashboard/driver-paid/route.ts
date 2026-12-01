import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { adminName } from '@/lib/server/driverRates';
import { setPaidMark, setPaidMarks } from '@/lib/server/driverPayStatus';
import { validateBulkPaidBody, validatePaidBody } from '@/utils/driverPayStatus';

export const dynamic = 'force-dynamic';

/**
 * PUT /api/admin/business-dashboard/driver-paid { date, driver, paid }   or, for many at once, { items: [{ date, driver }], paid } (up to 200)
 * Marks a driver's day Paid (stored with who and when) or back to Unpaid (the default: the mark is removed). Admins only.
 */
export async function PUT(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  const raw = await request.json().catch(() => null);
  if (raw && typeof raw === 'object' && 'items' in raw) {
    const bulk = validateBulkPaidBody(raw);
    if (!bulk) return NextResponse.json({ error: 'Send items (1 to 200, each a date YYYY-MM-DD and a driver) and paid true or false.' }, { status: 400 });
    try {
      const marks = await setPaidMarks(bulk.items, bulk.paid, await adminName(auth.userId));
      return NextResponse.json({ data: { paid: bulk.paid, count: bulk.items.length, marks } });
    } catch (error) {
      console.error('[driver-paid] bulk save failed', error);
      return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
    }
  }
  const body = validatePaidBody(raw);
  if (!body) return NextResponse.json({ error: 'Send a date (YYYY-MM-DD), a driver and paid true or false.' }, { status: 400 });
  try {
    const mark = await setPaidMark(body.date, body.driver, body.paid, await adminName(auth.userId));
    return NextResponse.json({ data: { paid: body.paid, mark } });
  } catch (error) {
    console.error('[driver-paid] could not save', error);
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
  }
}
