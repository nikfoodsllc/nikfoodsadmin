import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { adminName } from '@/lib/server/driverRates';
import { setPaidMark } from '@/lib/server/driverPayStatus';
import { validatePaidBody } from '@/utils/driverPayStatus';

export const dynamic = 'force-dynamic';

/**
 * PUT /api/admin/business-dashboard/driver-paid { date, driver, paid }
 * Marks a driver's day Paid (stored with who and when) or back to Unpaid (the default: the mark is removed). Admins only.
 */
export async function PUT(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  const body = validatePaidBody(await request.json().catch(() => null));
  if (!body) return NextResponse.json({ error: 'Send a date (YYYY-MM-DD), a driver and paid true or false.' }, { status: 400 });
  try {
    const mark = await setPaidMark(body.date, body.driver, body.paid, await adminName(auth.userId));
    return NextResponse.json({ data: { paid: body.paid, mark } });
  } catch (error) {
    console.error('[driver-paid] could not save', error);
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
  }
}
