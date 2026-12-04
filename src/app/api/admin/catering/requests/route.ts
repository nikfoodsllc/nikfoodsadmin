import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/adminAuth';
import { cleanAdminContact, loadSavedForm, makeRequestNo, requestsCollection, toCateringRequest, type CateringRequestDoc } from '@/lib/server/catering';

export const dynamic = 'force-dynamic';

/**
 * Catering requests. Admin only.
 *   GET                      -> every request, newest first
 *   POST { contact }         add one taken by phone or in person: the current form's questions start empty, fill them in after
 */
const LIST_CAP = 2000;

export async function GET(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const col = await requestsCollection();
    const docs = await col.find({}).sort({ createdAt: -1 }).limit(LIST_CAP).toArray();
    return NextResponse.json({ data: docs.map(toCateringRequest) });
  } catch (error) {
    console.error('Error in GET /api/admin/catering/requests:', error);
    return NextResponse.json({ error: 'Failed to load the requests' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = verifyAdminRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as { contact?: unknown } | null;
    const contact = cleanAdminContact(body?.contact);
    if (!contact.ok) return NextResponse.json({ error: contact.error }, { status: 400 });
    const { form } = await loadSavedForm();
    const answers = form.questions.map((q) => ({
      questionId: q.id,
      label: q.label,
      type: q.type,
      ...(q.options ? { options: q.options } : {}),
      ...(q.role ? { role: q.role } : {}),
      value: q.type === 'choice' ? [] : '',
    }));
    const now = new Date();
    const col = await requestsCollection();
    for (let attempt = 0; ; attempt++) {
      const doc = { status: 'new', source: 'admin', contact: contact.contact, eventDate: '', answers, items: [], notes: '', createdAt: now, updatedAt: now, createdBy: auth.userId, requestNo: makeRequestNo() } as Omit<CateringRequestDoc, '_id'>;
      try {
        const result = await col.insertOne(doc as CateringRequestDoc);
        return NextResponse.json({ data: toCateringRequest({ ...doc, _id: result.insertedId } as CateringRequestDoc), message: 'Request added' }, { status: 201 });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000 || attempt >= 4) throw error;
      }
    }
  } catch (error) {
    console.error('Error in POST /api/admin/catering/requests:', error);
    return NextResponse.json({ error: 'Failed to add the request' }, { status: 500 });
  }
}
