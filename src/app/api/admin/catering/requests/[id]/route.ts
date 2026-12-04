import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { CATERING_STATUSES, LIMITS, applyAnswerEdits, cleanBlock, cleanCateringItems, type CateringStatus } from '@/utils/catering';
import { cleanAdminContact, requestsCollection, toCateringRequest } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * One catering request. Admin only.
 *   PATCH { status?, contact?, answers?, items?, notes? }   change what is sent (answers: { [questionId]: value })
 *   DELETE                                                  remove it (spam, a test)
 */
const idOf = (raw: string) => (ObjectId.isValid(raw) && String(new ObjectId(raw)) === raw ? new ObjectId(raw) : null);

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    const col = await requestsCollection();
    const current = await col.findOne({ _id });
    if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });

    const set: Record<string, unknown> = {};
    if ('status' in body) {
      if (!CATERING_STATUSES.includes(body.status as CateringStatus)) return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
      set.status = body.status;
    }
    if ('contact' in body) {
      const c = cleanAdminContact(body.contact);
      if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
      set.contact = c.contact;
    }
    if ('answers' in body) {
      const a = applyAnswerEdits(current.answers ?? [], body.answers);
      if (!a.ok) return NextResponse.json({ error: a.error }, { status: 400 });
      set.answers = a.answers;
      set.eventDate = a.eventDate;
    }
    if ('items' in body) {
      const i = cleanCateringItems(body.items);
      if (!i.ok) return NextResponse.json({ error: i.error }, { status: 400 });
      set.items = i.items;
    }
    if ('notes' in body) set.notes = cleanBlock(body.notes, LIMITS.notes);
    if (Object.keys(set).length === 0) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    set.updatedAt = new Date();
    set.updatedBy = auth.userId;
    const updated = await col.findOneAndUpdate({ _id }, { $set: set }, { returnDocument: 'after' });
    if (!updated) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    return NextResponse.json({ data: toCateringRequest(updated), message: 'Saved' });
  } catch (error) {
    console.error('Error in PATCH /api/admin/catering/requests/[id]:', error);
    return NextResponse.json({ error: 'Failed to save' }, { status: 500 });
  }
}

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
