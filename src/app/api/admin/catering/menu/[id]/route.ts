import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { cleanMenuItem } from '@/utils/catering';
import { loadSavedForm, menuCollection, toMenuItem } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * One Catering Menu item (admin only).
 *   PUT { name, questionId, mark, unit, price, available }  change it (moving it to another section puts it at the end there)
 *   PATCH { move: 'up' | 'down' }                            swap it with its neighbour in the section
 *   DELETE                                                   remove it (requests already sent keep their picks)
 */
const idOf = (raw: string) => (ObjectId.isValid(raw) && String(new ObjectId(raw)) === raw ? new ObjectId(raw) : null);

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    const { form } = await loadSavedForm();
    const checked = cleanMenuItem(await request.json().catch(() => null), form);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    const col = await menuCollection();
    const current = await col.findOne({ _id });
    if (!current) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    let sequence = current.sequence;
    if (current.questionId !== checked.item.questionId) {
      const last = await col.find({ questionId: checked.item.questionId }).sort({ sequence: -1 }).limit(1).toArray();
      sequence = (last[0]?.sequence ?? -1) + 1;
    }
    const updated = await col.findOneAndUpdate({ _id }, { $set: { ...checked.item, sequence, updatedAt: new Date() } }, { returnDocument: 'after' });
    return NextResponse.json({ data: updated ? toMenuItem(updated) : null, message: 'Saved' });
  } catch (error) {
    console.error('Error in PUT /api/admin/catering/menu/[id]:', error);
    return NextResponse.json({ error: 'Failed to save' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    const body = (await request.json().catch(() => null)) as { move?: unknown } | null;
    if (body?.move !== 'up' && body?.move !== 'down') return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const col = await menuCollection();
    const current = await col.findOne({ _id });
    if (!current) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    // renumber the section 0..n-1 in its shown order, then swap with the neighbour
    const section = await col.find({ questionId: current.questionId }).sort({ sequence: 1, name: 1 }).toArray();
    const at = section.findIndex((d) => String(d._id) === String(_id));
    const to = body.move === 'up' ? at - 1 : at + 1;
    if (to < 0 || to >= section.length) return NextResponse.json({ data: { moved: false } });
    [section[at], section[to]] = [section[to], section[at]];
    await col.bulkWrite(section.map((d, i) => ({ updateOne: { filter: { _id: d._id }, update: { $set: { sequence: i } } } })));
    return NextResponse.json({ data: { moved: true } });
  } catch (error) {
    console.error('Error in PATCH /api/admin/catering/menu/[id]:', error);
    return NextResponse.json({ error: 'Failed to move' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const _id = idOf((await params).id);
    if (!_id) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    const r = await (await menuCollection()).deleteOne({ _id });
    if (r.deletedCount === 0) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    return NextResponse.json({ message: 'Item deleted' });
  } catch (error) {
    console.error('Error in DELETE /api/admin/catering/menu/[id]:', error);
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}
