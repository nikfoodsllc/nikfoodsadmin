import { describe, expect, it } from 'vitest';
import { applySoftEdit, canSoftEdit, editableParts, lineSpiceLevels, swapChoices, type EditLine } from './orderItemEdit';

const LEVELS = ['Mild (Kid Friendly)', 'Normal', 'Medium Spice', 'Spicy'];
const by = { id: 'admin1', name: 'Kunal' };
const at = new Date('2026-12-03T16:00:00Z');

const plain = (extra: Partial<EditLine> = {}): EditLine => ({ food: { name: 'Butter Chicken', hasSpiceLevel: true, spiceLevel: LEVELS }, spiceLevel: 'Normal', ...extra });

const opt = (id: string, name: string, price = 0, spice = true) => ({ _id: id, item: { _id: `f-${id}`, name, hasSpiceLevel: spice, spiceLevel: spice ? LEVELS : [] }, price });
const sections = [
  { _id: 'curry', title: 'Curry of the Day', selectedItems: [opt('kale', 'Kale Chane'), opt('rajma', 'Rajma'), opt('paneer', 'Paneer Butter Masala', 2)] },
  { _id: 'veg', title: 'Vegetable', selectedItems: [opt('bhindi', 'Bhindi'), opt('aloo', 'Aloo Gobi')] },
  { _id: 'staple', title: 'Choice of Staple', selectedItems: [opt('chapati', 'Chapati', 0, false), opt('rice', 'Jeera Rice', 0, false)] },
];
const perItemCombo = (): EditLine => ({
  food: { name: 'Veg Combo', hasCombo: true, hasSpiceLevel: true, spiceLevel: LEVELS, spiceMode: 'inherit', sections },
  spiceLevel: '',
  comboSelections: { curry: ['kale'], veg: ['bhindi'], staple: ['chapati'], 'spice:curry:kale': ['Normal'], 'spice:veg:bhindi': ['Spicy'] },
});
const legacyCombo = (): EditLine => ({
  food: { name: 'Old Combo', hasCombo: true, hasSpiceLevel: true, spiceLevel: LEVELS, sections },
  spiceLevel: 'Normal',
  comboSelections: { curry: ['kale'], veg: ['bhindi'], staple: ['chapati'] },
});

describe('which orders and items', () => {
  it('only open orders', () => {
    expect(canSoftEdit('confirmed')).toBe(true);
    expect(canSoftEdit('out_for_delivery')).toBe(true);
    expect(canSoftEdit('delivered')).toBe(false);
    expect(canSoftEdit('cancelled')).toBe(false);
  });
  it('spice levels of a plain item, none for an item without spice', () => {
    expect(lineSpiceLevels(plain())).toEqual(LEVELS);
    expect(lineSpiceLevels(plain({ food: { name: 'Gulab Jamun', hasSpiceLevel: false } }))).toEqual([]);
    expect(editableParts(plain({ food: { name: 'Gulab Jamun' } })).any).toBe(false);
  });
  it('per-part combos have no combo-wide level; legacy combos do', () => {
    expect(lineSpiceLevels(perItemCombo())).toEqual([]);
    expect(lineSpiceLevels(legacyCombo())).toEqual(LEVELS);
    expect(editableParts(perItemCombo()).any).toBe(true);
  });
  it('swap choices keep the price', () => {
    expect(swapChoices(sections[0], 'kale').map((o) => o._id)).toEqual(['kale', 'rajma']);
    expect(swapChoices(sections[0], 'paneer').map((o) => o._id)).toEqual(['paneer']);
  });
});

describe('spice level', () => {
  it('changes it and records who and what', () => {
    const r = applySoftEdit(plain(), { spiceLevel: 'Mild (Kid Friendly)' }, by, at);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line.spiceLevel).toBe('Mild (Kid Friendly)');
    expect(r.changes).toEqual([{ label: 'Spice', from: 'Normal', to: 'Mild (Kid Friendly)' }]);
    expect(r.line.softEdits).toEqual([{ at, by, changes: r.changes }]);
  });
  it('keeps earlier edits and does not touch the input', () => {
    const line = plain();
    const first = applySoftEdit(line, { spiceLevel: 'Spicy' }, by, at);
    expect(line.spiceLevel).toBe('Normal');
    if (!first.ok) throw new Error('first');
    const second = applySoftEdit(first.line, { spiceLevel: 'Mild (Kid Friendly)' }, by, at);
    expect(second.ok && second.line.softEdits?.length).toBe(2);
  });
  it('refuses a level not on offer, no change, and an item without spice', () => {
    expect(applySoftEdit(plain(), { spiceLevel: 'Extra Hot' }, by).ok).toBe(false);
    expect(applySoftEdit(plain(), { spiceLevel: 'Normal' }, by)).toEqual({ ok: false, error: 'Nothing changed.' });
    expect(applySoftEdit(plain({ food: { name: 'Gulab Jamun' } }), { spiceLevel: 'Mild (Kid Friendly)' }, by).ok).toBe(false);
  });
});

describe('combo', () => {
  it('changes a part spice level', () => {
    const line = perItemCombo();
    const r = applySoftEdit(line, { comboSelections: { ...line.comboSelections, 'spice:veg:bhindi': ['Mild (Kid Friendly)'] } }, by);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line.comboSelections?.['spice:veg:bhindi']).toEqual(['Mild (Kid Friendly)']);
    expect(r.changes).toEqual([{ label: 'Bhindi spice', from: 'Spicy', to: 'Mild (Kid Friendly)' }]);
  });
  it('swaps a pick at the same price, the new pick needs its own level', () => {
    const line = perItemCombo();
    const base = { ...line.comboSelections, curry: ['rajma'] };
    delete (base as Record<string, string[]>)['spice:curry:kale'];
    expect(applySoftEdit(line, { comboSelections: base }, by)).toEqual({ ok: false, error: 'Pick a spice level for Rajma.' });
    const r = applySoftEdit(line, { comboSelections: { ...base, 'spice:curry:rajma': ['Medium Spice'] } }, by);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.line.comboSelections).toEqual({ curry: ['rajma'], veg: ['bhindi'], staple: ['chapati'], 'spice:veg:bhindi': ['Spicy'], 'spice:curry:rajma': ['Medium Spice'] });
    expect(r.changes).toContainEqual({ label: 'Curry of the Day', from: 'Kale Chane', to: 'Rajma' });
  });
  it('a staple swap needs no spice; the removed part loses its level', () => {
    const line = perItemCombo();
    const r = applySoftEdit(line, { comboSelections: { ...line.comboSelections, staple: ['rice'] } }, by);
    expect(r.ok && r.line.comboSelections?.staple).toEqual(['rice']);
  });
  it('refuses a dearer swap, a different number of picks, an unknown option and an unknown section', () => {
    const line = perItemCombo();
    const sel = line.comboSelections!;
    expect(applySoftEdit(line, { comboSelections: { ...sel, curry: ['paneer'], 'spice:curry:paneer': ['Normal'] } }, by).ok).toBe(false);
    expect(applySoftEdit(line, { comboSelections: { ...sel, staple: ['chapati', 'rice'] } }, by).ok).toBe(false);
    expect(applySoftEdit(line, { comboSelections: { ...sel, staple: ['naan'] } }, by).ok).toBe(false);
    expect(applySoftEdit(line, { comboSelections: { ...sel, extra: ['x'] } }, by).ok).toBe(false);
    expect(applySoftEdit(plain(), { comboSelections: {} }, by).ok).toBe(false);
  });
  it('legacy combo: combo-wide spice changes', () => {
    const r = applySoftEdit(legacyCombo(), { spiceLevel: 'Spicy' }, by);
    expect(r.ok && r.line.spiceLevel).toBe('Spicy');
  });
  it('never touches price, quantity, eco or portion', () => {
    const line = { ...plain(), price: 12.99, quantity: 2, isEcoFriendlyContainer: true, selectedPortion: '12Oz' };
    const r = applySoftEdit(line, { spiceLevel: 'Spicy', ...({ price: 1, quantity: 9 } as object) }, by);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.line.price, r.line.quantity, r.line.isEcoFriendlyContainer, r.line.selectedPortion]).toEqual([12.99, 2, true, '12Oz']);
  });
});
