import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATERING_FORM,
  answerByRole,
  applyAnswerEdits,
  cleanCateringForm,
  cleanCateringItems,
  cleanCateringRequest,
  cleanPhone,
  statusOf,
  formatTime,
  itemsTotal,
  parseMoney,
  splitCateringAddress,
  applyMenu,
  cleanMenuItem,
  guessMark,
  seedMenuItems,
  type CateringMenuItem,
  pickHint,
  pickedItems,
} from './catering';

const contact = { name: 'Asha R', phone: '(206) 555-0101', email: 'Asha@Example.com ' };
const good = {
  contact,
  answers: {
    'event-date': '2026-12-20',
    'event-time': '18:30',
    service: ['Delivery'],
    guests: '30 adults\n10 kids',
    location: '98052',
    'appetizers-veg': ['Mumbai Vada Pav', 'Punjabi Samosa'],
    biryani: ['Veg Biryani'],
  },
};

describe('the default form', () => {
  it('passes its own check and keeps every question of the Google Form', () => {
    const r = cleanCateringForm(DEFAULT_CATERING_FORM);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.form.questions).toHaveLength(DEFAULT_CATERING_FORM.questions.length);
    expect(r.form.questions.filter((q) => q.type === 'choice' && q.role !== 'service')).toHaveLength(14);
    expect(r.form.questions.find((q) => q.id === 'appetizers-veg')?.options).toHaveLength(19);
    expect(r.form.questions.map((q) => q.role).filter(Boolean)).toEqual(['eventDate', 'eventTime', 'service', 'guests', 'location']);
  });
  it('shows pick limits as hints', () => {
    expect(pickHint({ type: 'choice', maxPicks: 4 })).toBe('Pick up to 4');
    expect(pickHint({ type: 'choice', maxPicks: 1 })).toBe('Pick one');
    expect(pickHint({ type: 'choice', maxPicks: null })).toBe('');
    expect(pickHint({ type: 'text' })).toBe('');
  });
});

describe('cleanCateringRequest', () => {
  it('accepts a good request and cleans the contact', () => {
    const r = cleanCateringRequest(DEFAULT_CATERING_FORM, good, '2026-12-04');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.contact).toEqual({ name: 'Asha R', phone: '2065550101', email: 'asha@example.com' });
    expect(r.request.eventDate).toBe('2026-12-20');
    expect(r.request.answers).toHaveLength(DEFAULT_CATERING_FORM.questions.length);
    expect(answerByRole(r.request.answers, 'guests')).toBe('30 adults · 10 kids');
    expect(pickedItems(r.request.answers)).toEqual([
      { section: 'Appetizers (Vegetarian)', item: 'Mumbai Vada Pav' },
      { section: 'Appetizers (Vegetarian)', item: 'Punjabi Samosa' },
      { section: "Biryani's", item: 'Veg Biryani' },
    ]);
    // a copy of the options is stored with the answer
    expect(r.request.answers.find((a) => a.questionId === 'biryani')?.options).toHaveLength(5);
  });
  it('refuses missing contact details and required answers', () => {
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, contact: { ...contact, name: ' ' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'name' });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, contact: { ...contact, phone: '555-0101' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'phone' });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, contact: { ...contact, email: 'nope' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'email' });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, guests: '  ' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'guests' });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, 'event-date': '' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'event-date' });
  });
  it('refuses past or impossible dates and too many picks', () => {
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, 'event-date': '2026-12-03' } }, '2026-12-04')).toMatchObject({ ok: false });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, 'event-date': '2026-02-30' } }, '2026-12-04')).toMatchObject({ ok: false });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, biryani: ['Veg Biryani', 'Chicken Biryani'] } }, '2026-12-04')).toMatchObject({ ok: false, field: 'biryani' });
  });
  it('drops picks that are not options and questions that do not exist', () => {
    const r = cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, biryani: ['Pizza'], hacked: 'x' } }, '2026-12-04');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.answers.find((a) => a.questionId === 'biryani')?.value).toEqual([]);
    expect(r.request.answers.some((a) => a.questionId === 'hacked')).toBe(false);
  });
  it('accepts a phone with a leading 1', () => {
    expect(cleanPhone('+1 206 555 0101')).toBe('2065550101');
    expect(cleanPhone('12345')).toBeNull();
  });
});

describe('address questions', () => {
  it('the default location question is an address and keeps typed text (a zip code works)', () => {
    expect(DEFAULT_CATERING_FORM.questions.find((q) => q.id === 'location')?.type).toBe('address');
    const r = cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, location: '  123 Main St,\n Redmond, WA 98052, USA ' } }, '2026-12-04');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(answerByRole(r.request.answers, 'location')).toBe('123 Main St, Redmond, WA 98052, USA');
  });
  it('can be saved in a form, be required and carry the location role', () => {
    const f = cleanCateringForm({ title: 'x', contact: { name: true, phone: true, email: true }, questions: [{ type: 'address', label: 'Venue', required: true, role: 'location' }] });
    expect(f.ok).toBe(true);
    if (!f.ok) return;
    expect(f.form.questions[0]).toMatchObject({ type: 'address', required: true, role: 'location' });
    expect(cleanCateringRequest(f.form, { contact, answers: { venue: ' ' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'venue' });
  });
});

describe('contact rules', () => {
  const optional = { ...DEFAULT_CATERING_FORM, contact: { name: false, phone: true, email: false } };
  it('lets optional boxes stay empty but still checks what is typed', () => {
    const r = cleanCateringRequest(optional, { ...good, contact: { name: '', phone: '2065550101', email: '' } }, '2026-12-04');
    expect(r.ok).toBe(true);
    expect(cleanCateringRequest(optional, { ...good, contact: { name: '', phone: '2065550101', email: 'bad' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'email' });
    expect(cleanCateringRequest(optional, { ...good, contact: { name: '', phone: '', email: 'a@b.co' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'phone' });
  });
  it('refuses a form where neither phone nor email is required, and treats old saves as all required', () => {
    expect(cleanCateringForm({ ...DEFAULT_CATERING_FORM, contact: { name: true, phone: false, email: false } }).ok).toBe(false);
    const old = { title: 'x', intro: '', questions: DEFAULT_CATERING_FORM.questions } as never;
    expect(cleanCateringRequest(old, { ...good, contact: { name: 'Asha', phone: '2065550101', email: '' } }, '2026-12-04')).toMatchObject({ ok: false, field: 'email' });
  });
});

describe('cleanCateringForm', () => {
  it('keeps ids, makes new ones unique, caps the pick limit and drops duplicate options', () => {
    const r = cleanCateringForm({
      title: ' Party   Catering ',
      contact: { name: true, phone: true, email: false },
      intro: 'a\n\n\n\nb',
      questions: [
        { id: 'event-date', type: 'date', label: 'When?', required: true, role: 'eventDate' },
        { type: 'choice', label: 'Sweets', options: ['Jalebi', 'jalebi', 'Ladoo', ''], maxPicks: 9 },
        { type: 'choice', label: 'Sweets', options: ['Barfi'], maxPicks: '' },
        { type: 'text', label: 'Venue', role: 'eventDate' },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.form.title).toBe('Party Catering');
    expect(r.form.intro).toBe('a\n\nb');
    expect(r.form.questions.map((q) => q.id)).toEqual(['event-date', 'sweets', 'sweets-2', 'venue']);
    expect(r.form.questions[1].options).toEqual(['Jalebi', 'Ladoo']);
    expect(r.form.questions[1].maxPicks).toBe(2);
    expect(r.form.questions[2].maxPicks).toBeNull();
    expect(r.form.questions[3].role).toBeUndefined(); // a text question cannot be the event date
  });
  it('refuses a form without title, questions or options', () => {
    expect(cleanCateringForm({ title: '', questions: [{ type: 'text', label: 'a' }] }).ok).toBe(false);
    expect(cleanCateringForm({ title: 'x', questions: [] }).ok).toBe(false);
    expect(cleanCateringForm({ title: 'x', questions: [{ type: 'choice', label: 'a', options: [] }] }).ok).toBe(false);
    expect(cleanCateringForm({ title: 'x', questions: [{ type: 'video', label: 'a' }] }).ok).toBe(false);
  });
});

describe('agreed items', () => {
  it('parses money', () => {
    expect(parseMoney('45')).toBe(45);
    expect(parseMoney('$1,250.5')).toBe(1250.5);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeUndefined();
    expect(parseMoney('1.234')).toBeUndefined();
  });
  it('cleans lines, drops empty ones and totals the priced ones', () => {
    const r = cleanCateringItems([
      { name: 'Paneer Tikka Sliders', quantity: '2', unit: 'tray', price: '65', note: '' },
      { name: '', quantity: 1 },
      { name: 'Mango Lassi', quantity: 40, unit: 'cup', price: '3.5' },
      { name: 'Delivery & setup', quantity: 1, price: '' },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.items).toHaveLength(3);
    expect(itemsTotal(r.items)).toEqual({ total: 270, unpriced: 1 });
  });
  it('refuses a bad quantity or price', () => {
    expect(cleanCateringItems([{ name: 'A', quantity: 0 }]).ok).toBe(false);
    expect(cleanCateringItems([{ name: 'A', quantity: 'two' }]).ok).toBe(false);
    expect(cleanCateringItems([{ name: 'A', quantity: 1, price: 'free' }]).ok).toBe(false);
  });
});

describe('time, delivery or pickup, address split', () => {
  it('the default form asks the event time and delivery or pickup, both required', () => {
    const t = DEFAULT_CATERING_FORM.questions.find((q) => q.id === 'event-time');
    const s = DEFAULT_CATERING_FORM.questions.find((q) => q.id === 'service');
    expect(t).toMatchObject({ type: 'time', required: true, role: 'eventTime' });
    expect(s).toMatchObject({ type: 'choice', required: true, maxPicks: 1, options: ['Delivery', 'Pickup', 'Undecided'], role: 'service' });
    expect(cleanCateringForm(DEFAULT_CATERING_FORM).ok).toBe(true);
  });
  it('checks and shows times', () => {
    expect(formatTime('18:30')).toBe('6:30 PM');
    expect(formatTime('00:15')).toBe('12:15 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
    const bad = cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, 'event-time': '25:00' } }, '2026-12-04');
    expect(bad).toMatchObject({ ok: false, field: 'event-time' });
    const missing = cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, 'event-time': '' } }, '2026-12-04');
    expect(missing).toMatchObject({ ok: false, field: 'event-time' });
  });
  it('needs one of delivery, pickup or undecided', () => {
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, service: [] } }, '2026-12-04')).toMatchObject({ ok: false, field: 'service' });
    expect(cleanCateringRequest(DEFAULT_CATERING_FORM, { ...good, answers: { ...good.answers, service: ['Delivery', 'Pickup'] } }, '2026-12-04')).toMatchObject({ ok: false, field: 'service' });
  });
  it('splits an address for Create Offline Order', () => {
    expect(splitCateringAddress('400 Broad St, Seattle, WA 98109, USA')).toEqual({ street: '400 Broad St', city: 'Seattle', zip: '98109' });
    expect(splitCateringAddress('98052')).toEqual({ street: '', city: '', zip: '98052' });
    expect(splitCateringAddress('Unit 4, 12 Main St, Redmond, WA 98052')).toEqual({ street: 'Unit 4, 12 Main St', city: 'Redmond', zip: '98052' });
    expect(splitCateringAddress('near the park 98052')).toEqual({ street: 'near the park 98052', city: '', zip: '98052' });
  });
});

describe('statuses', () => {
  it('has no quote status; an old quoted request reads as contacted', () => {
    expect(statusOf('quoted')).toBe('contacted');
    expect(statusOf('confirmed')).toBe('confirmed');
    expect(statusOf('junk')).toBe('new');
  });
});

describe('applyAnswerEdits', () => {
  it('changes only the sent values and keeps picks inside the stored options', () => {
    const r = cleanCateringRequest(DEFAULT_CATERING_FORM, good, '2026-12-04');
    if (!r.ok) throw new Error('setup');
    const e = applyAnswerEdits(r.request.answers, { 'event-date': '2026-12-27', biryani: ['Chicken Biryani', 'Veg Biryani', 'Pizza'] });
    expect(e.ok).toBe(true);
    if (!e.ok) return;
    expect(e.eventDate).toBe('2026-12-27');
    expect(e.answers.find((a) => a.questionId === 'biryani')?.value).toEqual(['Chicken Biryani', 'Veg Biryani']);
    expect(e.answers.find((a) => a.questionId === 'guests')?.value).toBe('30 adults\n10 kids');
    expect(applyAnswerEdits(r.request.answers, { 'event-date': 'soon' }).ok).toBe(false);
  });
});

describe('Catering Menu', () => {
  const seeded = seedMenuItems(DEFAULT_CATERING_FORM);
  const items: CateringMenuItem[] = seeded.map((i, n) => ({ ...i, id: String(n) }));
  it('starts from the form: every menu section item once, Delivery or pickup left out', () => {
    expect(seeded.some((i) => i.questionId === 'service')).toBe(false);
    expect(seeded.filter((i) => i.questionId === 'appetizers-veg')).toHaveLength(19);
    expect(seeded.every((i) => i.price === null && i.available)).toBe(true);
  });
  it('guesses veg / non-veg', () => {
    expect(guessMark('Main Course (Non-Veg)', 'Butter Chicken')).toBe('nonveg');
    expect(guessMark('Kids Party Menu', 'Chicken Nuggets')).toBe('nonveg');
    expect(guessMark('Appetizers (Vegetarian)', 'Egg Puff Patties')).toBe('nonveg');
    expect(guessMark('Biryani\'s', 'Veg Paneer Biryani')).toBe('veg');
    expect(guessMark('Desserts', 'Gulab Jamun')).toBe('veg');
  });
  it('the customer form takes the available items, in menu order, with marks, and keeps typed questions', () => {
    const changed = items.map((i) => (i.name === 'Veg Biryani' ? { ...i, available: false } : i.name === 'Mumbai Tawa Pulao (Hot favorites)' ? { ...i, sequence: -1 } : i));
    const f = applyMenu(DEFAULT_CATERING_FORM, changed, true);
    const biryani = f.questions.find((x) => x.id === 'biryani')!;
    expect(biryani.options?.[0]).toBe('Mumbai Tawa Pulao (Hot favorites)');
    expect(biryani.options).not.toContain('Veg Biryani');
    expect(biryani.optionMarks?.['Chicken Biryani']).toBe('nonveg');
    expect(f.questions.find((x) => x.id === 'service')?.options).toEqual(['Delivery', 'Pickup', 'Undecided']);
  });
  it('leaves out a section with nothing available, and keeps the typed form until the menu is set up', () => {
    const f = applyMenu(DEFAULT_CATERING_FORM, items.filter((i) => i.questionId !== 'raita'), true);
    expect(f.questions.some((x) => x.id === 'raita')).toBe(false);
    expect(applyMenu(DEFAULT_CATERING_FORM, [], false)).toBe(DEFAULT_CATERING_FORM);
  });
  it('a request is checked against the menu items', () => {
    const f = applyMenu(DEFAULT_CATERING_FORM, items.filter((i) => i.name !== 'Veg Biryani'), true);
    const r = cleanCateringRequest(f, { ...good, answers: { ...good.answers, biryani: ['Veg Biryani'] } }, '2026-12-04');
    expect(r.ok && r.request.answers.find((a) => a.questionId === 'biryani')?.value).toEqual([]);
  });
  it('checks a menu item from the admin', () => {
    expect(cleanMenuItem({ name: ' Paneer Tikka ', questionId: 'appetizers-veg', price: '$65', unit: 'tray', mark: 'veg' }, DEFAULT_CATERING_FORM)).toEqual({ ok: true, item: { name: 'Paneer Tikka', questionId: 'appetizers-veg', mark: 'veg', unit: 'tray', price: 65, available: true } });
    expect(cleanMenuItem({ name: 'X', questionId: 'appetizers-veg' }, DEFAULT_CATERING_FORM).ok).toBe(false);
    expect(cleanMenuItem({ name: 'Paneer', questionId: 'service' }, DEFAULT_CATERING_FORM).ok).toBe(false);
    expect(cleanMenuItem({ name: 'Paneer', questionId: 'appetizers-veg', price: 'lots' }, DEFAULT_CATERING_FORM).ok).toBe(false);
  });
  it('a saved form keeps its menu sections without typed choices', () => {
    const r = cleanCateringForm({ title: 'x', contact: { name: true, phone: true, email: true }, questions: [{ id: 'sweets', type: 'choice', label: 'Sweets', fromMenu: true, options: [], maxPicks: 2 }] });
    expect(r.ok && r.form.questions[0]).toMatchObject({ fromMenu: true, options: [], maxPicks: 2 });
  });
});
