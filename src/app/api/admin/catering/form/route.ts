import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { DEFAULT_CATERING_FORM, cleanCateringForm } from '@/utils/catering';
import { FORM_COLLECTION, ensureMenuSeeded, loadSavedForm } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * The catering form customers fill in on www.nikfoods.com/catering. Admin only.
 *   GET                 -> { form, isDefault, defaultForm }
 *   PUT { form }        save it (the website shows it at once; old requests keep their own copy of the questions)
 */
export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    // the menu is filled from the form before anyone can change the sections
    await ensureMenuSeeded();
    const saved = await loadSavedForm();
    return NextResponse.json({ data: { ...saved, defaultForm: DEFAULT_CATERING_FORM } });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/form:', error);
    return NextResponse.json({ error: 'Failed to load the form' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { form?: unknown } | null;
    await ensureMenuSeeded();
    const checked = cleanCateringForm(body?.form);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    const col = await db.getDb().then((d) => d.collection<Record<string, unknown>>(FORM_COLLECTION));
    const updatedAt = new Date();
    await col.updateOne({ _id: 'main' } as never, { $set: { ...checked.form, updatedAt, updatedBy: auth.userId } }, { upsert: true });
    return NextResponse.json({ data: { form: checked.form, isDefault: false, updatedAt: updatedAt.toISOString() }, message: 'Form saved' });
  } catch (error) {
    console.error('Error in PUT /api/admin/catering/form:', error);
    return NextResponse.json({ error: 'Failed to save the form' }, { status: 500 });
  }
}
