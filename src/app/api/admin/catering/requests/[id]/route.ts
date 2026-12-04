import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { requestsCollection } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * One catering request. Admin only.
 *   DELETE   remove it (spam, a test). Requests are read-only otherwise.
 */
const idOf = (raw: string) => (ObjectId.isValid(raw) && String(new ObjectId(raw)) === raw ? new ObjectId(raw) : null);

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const col = await requestsCollection();
    const result = await col.deleteOne({ _id });
    if (result.deletedCount === 0) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    return NextResponse.json({ message: 'Request deleted' });
  } catch (error) {
    console.error('Error in DELETE /api/admin/catering/requests/[id]:', error);
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}
