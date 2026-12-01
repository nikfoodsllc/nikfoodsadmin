import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { adminName } from '@/lib/server/driverRates';
import { saveOverride } from '@/lib/server/driverPayStatus';
import { validateOverrideBody } from '@/utils/driverPayStatus';

export const dynamic = 'force-dynamic';

/**
 * PUT /api/admin/business-dashboard/driver-override { date, driver, paidMinutes?, deliveries?, pay?, note? }
 * Corrects one driver's day on the Drivers tab. Values left out keep OptimoRoute's planned numbers; with none given the
 * correction is removed. Saved with who changed it and when. Admins only.
 */
export async function PUT(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  const body = validateOverrideBody(await request.json().catch(() => null));
  if (!body) return NextResponse.json({ error: 'Send a date, a driver and numbers that are 0 or more (time in whole minutes up to 24 hours, deliveries a whole number).' }, { status: 400 });
  try {
    const override = await saveOverride(body, await adminName(auth.userId));
    return NextResponse.json({ data: { override } });
  } catch (error) {
    console.error('[driver-override] could not save', error);
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
  }
}
