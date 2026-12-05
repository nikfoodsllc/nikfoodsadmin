import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { renumberOldRequests, requestsCollection, toCateringRequest } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * Catering requests (what customers sent from the catering page). Admin only, read-only.
 *   GET   -> every request, newest first
 */
const LIST_CAP = 2000;

export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    // old CAT-... numbers become normal order numbers
    await renumberOldRequests().catch((error) => console.error('[catering] renumbering failed', error));
    const col = await requestsCollection();
    const docs = await col.find({}).sort({ createdAt: -1 }).limit(LIST_CAP).toArray();
    return NextResponse.json({ data: docs.map(toCateringRequest) });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/requests:', error);
    return NextResponse.json({ error: 'Failed to load the requests' }, { status: 500 });
  }
}
