import { describe, expect, it } from 'vitest';
import { setItemOnDays, weekState } from './dayWiseSelection';

const days = ['2026-12-02', '2026-12-03', '2026-12-04'];
const value = [
  { day: '2026-12-02', items: ['a', 'b'] },
  { day: '2026-12-03', items: ['b'] },
  { day: '2026-11-30', items: ['a'] },
];

describe('weekState', () => {
  it('all / some / none', () => {
    expect(weekState(value, days, 'b')).toBe('some');
    expect(weekState(value, ['2026-12-02', '2026-12-03'], 'b')).toBe('all');
    expect(weekState(value, days, 'z')).toBe('none');
    expect(weekState(value, [], 'b')).toBe('none');
  });
});

describe('setItemOnDays', () => {
  it('adds to every shown day once, creates missing days, keeps other items and days', () => {
    const r = setItemOnDays(value, days, 'a', true);
    expect(r.find((v) => v.day === '2026-12-02')!.items).toEqual(['a', 'b']);
    expect(r.find((v) => v.day === '2026-12-03')!.items).toEqual(['b', 'a']);
    expect(r.find((v) => v.day === '2026-12-04')!.items).toEqual(['a']);
    expect(r.find((v) => v.day === '2026-11-30')!.items).toEqual(['a']);
    expect(weekState(r, days, 'a')).toBe('all');
  });
  it('removes from shown days only and does not change the input', () => {
    const r = setItemOnDays(value, days, 'b', false);
    expect(weekState(r, days, 'b')).toBe('none');
    expect(r.find((v) => v.day === '2026-11-30')!.items).toEqual(['a']);
    expect(value[0].items).toEqual(['a', 'b']);
  });
});

import { moveInDay } from './dayWiseSelection';
describe('moveInDay', () => {
  it('swaps with the neighbour in the same group, skipping other groups', () => {
    expect(moveInDay(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'x', 'a', 'c']);
    expect(moveInDay(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'x', 'c', 'b']);
    expect(moveInDay(['a', 'b'], ['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    expect(moveInDay(['a', 'b'], ['a', 'b'], 'b', 1)).toEqual(['a', 'b']);
  });
});
