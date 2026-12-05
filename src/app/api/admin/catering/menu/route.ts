import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { cleanMenuItem } from '@/utils/catering';
import { ensureMenuSeeded, loadMenu, loadSavedForm, menuCollection, toMenuItem } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * The Catering Menu (admin only). The customer page shows each section's available items (names and veg / non-veg marks only).
 *   GET                                                   -> { sections: [{ id, label }], items }   (filled from the form the first time)
 *   POST { name, questionId, mark, unit, price, available } add an item at the end of its section
 */
export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    await ensureMenuSeeded();
    const [{ form }, items] = await Promise.all([loadSavedForm(), loadMenu()]);
    const sections = form.questions.filter((q) => q.type === 'choice' && q.fromMenu).map((q) => ({ id: q.id, label: q.label }));
    return NextResponse.json({ data: { sections, items } });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/menu:', error);
    return NextResponse.json({ error: 'Failed to load the menu' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = await request.json().catch(() => null);
    const { form } = await loadSavedForm();
    const checked = cleanMenuItem(body, form);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    const col = await menuCollection();
    const last = await col.find({ questionId: checked.item.questionId }).sort({ sequence: -1 }).limit(1).toArray();
    const now = new Date();
    const doc = { _id: new ObjectId(), ...checked.item, sequence: (last[0]?.sequence ?? -1) + 1, createdAt: now, updatedAt: now };
    await col.insertOne(doc);
    return NextResponse.json({ data: toMenuItem(doc), message: 'Item added' }, { status: 201 });
  } catch (error) {
    console.error('Error in POST /api/admin/catering/menu:', error);
    return NextResponse.json({ error: 'Failed to add the item' }, { status: 500 });
  }
}
