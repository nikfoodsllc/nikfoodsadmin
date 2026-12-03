import { describe, expect, it } from 'vitest';
import { adminIdsIn, buildOrderTranscript, dayLabel } from './orderTranscript';

const order = {
  createdAt: '2026-10-19T17:00:00Z',
  status: 'confirmed',
  paymentStatus: 'paid',
  paymentMethod: 'Credit Card',
  totalPaid: 43,
  emailStatus: { status: 'sent', lastAttempt: '2026-10-19T17:01:00Z' },
  reschedules: [
    {
      at: '2026-10-19T20:00:00Z',
      by: { id: 'a1', name: 'Nikita' },
      changes: [
        { name: 'Kadhai Chicken', quantity: 1, fromDeliveryDate: '2026-10-22', toDate: '2026-10-20' },
        { name: 'Spl. Punjabi Kadhi Pakora', quantity: 2, fromDeliveryDate: '2026-10-22', toDate: '2026-10-20' },
      ],
    },
  ],
  creditsIssued: [{ at: '2026-10-19T21:00:00Z', by: '64b7f0c2a1b2c3d4e5f60001', amount: 8, items: [{ name: 'X', quantity: 1, amount: 8 }], note: 'late' }],
  statusHistory: [{ at: '2026-10-19T22:00:00Z', by: { id: '64b7f0c2a1b2c3d4e5f60001' }, from: 'confirmed', to: 'cancelled' }],
};

describe('buildOrderTranscript', () => {
  it('lists everything newest first with who did it', () => {
    const events = buildOrderTranscript(order, { '64b7f0c2a1b2c3d4e5f60001': 'Shrey' });
    expect(events.map((e) => e.kind)).toEqual(['cancel', 'credit', 'date', 'email', 'payment', 'order']);
    expect(events[0].by).toBe('Shrey');
    expect(events[2].text).toBe('Delivery date changed: 2 items moved from Thu, Oct 22 to Tue, Oct 20');
    expect(events[2].details).toEqual(['Kadhai Chicken', '2 × Spl. Punjabi Kadhi Pakora']);
    expect(events[2].by).toBe('Nikita');
    expect(events[1].details).toContain('Note to customer: late');
  });
  it('wording for store credit payments, an admin order, a failed email and a plain cancel', () => {
    const e = buildOrderTranscript({ createdAt: '2026-10-19T17:00:00Z', source: 'admin', createdByAdmin: 'x', paymentStatus: 'paid', totalPaid: 10, storeCreditUsed: 10, storeCreditState: 'applied', status: 'cancelled', updatedAt: '2026-10-20T00:00:00Z', emailStatus: { status: 'failed', lastAttempt: '2026-10-19T17:02:00Z', error: 'boom' } });
    const texts = e.map((x) => x.text);
    expect(texts).toContain('Paid in full with store credit ($10.00)');
    expect(texts).toContain('Order entered by an admin');
    expect(texts).toContain('Order cancelled');
    expect(texts).toContain('Confirmation email failed to send');
  });
  it('knows which admin ids to look up and formats days', () => {
    expect(adminIdsIn(order)).toEqual(['64b7f0c2a1b2c3d4e5f60001']);
    expect(dayLabel('2026-10-22')).toBe('Thu, Oct 22');
  });
  it('lists special instruction changes', () => {
    const events = buildOrderTranscript({
      noteChanges: [
        { at: '2026-11-20T10:00:00Z', by: { id: 'a1', name: 'Kunal' }, name: 'Dal', deliveryDate: '2026-11-24', from: '', to: 'no salt' },
        { at: '2026-11-20T11:00:00Z', by: 'b2', name: 'Dal', deliveryDate: '2026-11-24', from: 'no salt', to: 'less salt' },
        { at: '2026-11-20T12:00:00Z', name: 'Dal', from: 'less salt', to: '' },
        { at: '2026-11-20T13:00:00Z', admin: true, name: 'Rice', from: '', to: 'pack separately' },
      ],
    }, { b2: 'Shrey' });
    expect(events.map((e) => e.text)).toEqual([
      'Admin note added: Rice',
      'Special instructions removed: Dal',
      'Special instructions changed: Dal (Tue, Nov 24)',
      'Special instructions added: Dal (Tue, Nov 24)',
    ]);
    expect(events[2]).toMatchObject({ kind: 'note', details: ['Before: no salt', 'Now: less salt'], by: 'Shrey' });
    expect(events[3].by).toBe('Kunal');
    expect(adminIdsIn({ noteChanges: [{ at: null, by: '0123456789abcdef01234567' }] })).toEqual(['0123456789abcdef01234567']);
  });
});

describe('soft item changes', () => {
  it('lists a spice change with who made it', () => {
    const events = buildOrderTranscript(
      { items: [{ deliveryDate: '2026-12-04', items: [{ food: { name: 'Butter Chicken' }, softEdits: [{ at: '2026-12-03T16:00:00Z', by: { id: 'x', name: 'Kunal' }, changes: [{ label: 'Spice', from: 'Normal', to: 'Mild (Kid Friendly)' }] }] }] }] } as never,
      {},
    );
    const e = events.find((x) => x.text.startsWith('Item changed'));
    expect(e?.text).toBe('Item changed: Butter Chicken (Fri, Dec 4)');
    expect(e?.details).toEqual(['Spice: Normal → Mild (Kid Friendly)']);
    expect(e?.by).toBe('Kunal');
  });
});
