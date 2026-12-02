/**
 * Menu Builder > Import menu: read a menu pasted from a notes app and match each line to a food item.
 *
 *   Wednesday (12/03)        <- a day heading: weekday, optionally with (mm/dd)
 *   Rajma
 *   Spl Dhaba Dal
 *
 *   Thursday                 <- only the weekday: the next open Thursday after today
 *   ...
 *
 * Pure helpers, shared by the dialog and the tests.
 */

import { isDateKey, weekdayIndex } from '@/utils/lockedMenu';

const WEEKDAYS: Array<[number, string[]]> = [
  [0, ['sun', 'sunday']],
  [1, ['mon', 'monday']],
  [2, ['tue', 'tues', 'tuesday']],
  [3, ['wed', 'weds', 'wednesday']],
  [4, ['thu', 'thur', 'thurs', 'thursday']],
  [5, ['fri', 'friday']],
  [6, ['sat', 'saturday']],
];
const WEEKDAY_BY_WORD = new Map(WEEKDAYS.flatMap(([n, words]) => words.map((w) => [w, n] as const)));
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** words that may follow the weekday on a heading line besides the date ("Wednesday menu") */
const HEADING_FILLER = new Set(['menu', 'items', 'dishes', 'special', 'specials']);

export interface ParsedDay {
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
  /** the heading as typed */
  heading: string;
  /** month and day when the heading had a date, e.g. 12/03 */
  month?: number;
  day?: number;
  lines: string[];
}

export interface ParsedMenu {
  days: ParsedDay[];
  /** item lines above the first day heading */
  orphanLines: string[];
}

function stripDecoration(line: string): string {
  return line
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/^[\s\-–—*•·◦▪●○✓✔☐☑>#]+/, '')
    .replace(/^\d{1,2}\s*[.)]\s+/, '')
    .replace(/\s*\$\s?\d+(\.\d{1,2})?\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A day heading: "Wednesday", "Wed (12/3)", "Wednesday 12/03:", "WEDNESDAY - 12/03 menu". Null when the line is an item. */
export function parseHeading(raw: string): Omit<ParsedDay, 'lines'> | null {
  const line = stripDecoration(raw).replace(/[:]+$/, '').trim();
  const m = line.match(/^([a-z]+)\.?(.*)$/i);
  if (!m) return null;
  const weekday = WEEKDAY_BY_WORD.get(m[1].toLowerCase());
  if (weekday === undefined) return null;
  let rest = m[2];
  let month: number | undefined;
  let day: number | undefined;
  const date = rest.match(/(\d{1,2})\s*[/\-.]\s*(\d{1,2})(?:\s*[/\-.]\s*\d{2,4})?/);
  if (date) {
    const mm = Number(date[1]);
    const dd = Number(date[2]);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    month = mm;
    day = dd;
    rest = rest.replace(date[0], ' ');
  }
  const words = rest.toLowerCase().replace(/[()[\]\-–—,:*_]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.every((w) => HEADING_FILLER.has(w))) return null;
  return { weekday, heading: line, ...(month ? { month, day } : {}) };
}

/** Split pasted text into days and their item lines. A weekday repeated later adds to the same day. */
export function parseMenuText(text: string): ParsedMenu {
  const days: ParsedDay[] = [];
  const orphanLines: string[] = [];
  let current: ParsedDay | null = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const heading = parseHeading(raw);
    if (heading) {
      const same = days.find((d) => d.weekday === heading.weekday && d.month === heading.month && d.day === heading.day);
      current = same ?? { ...heading, lines: [] };
      if (!same) days.push(current);
      continue;
    }
    const item = stripDecoration(raw);
    if (!item) continue;
    if (current) current.lines.push(item);
    else orphanLines.push(item);
  }
  return { days, orphanLines };
}

export interface DayDate {
  /** YYYY-MM-DD, or '' when none fits */
  date: string;
  /** shown in the preview */
  warning?: string;
}

/**
 * The calendar day for a parsed heading.
 * With (mm/dd): that date, in the year that puts it closest to today (12/30 typed on Jan 2 is last year's, 1/2 typed on Dec 30 is next year's).
 * Weekday only: the first open day after today on that weekday.
 */
export function dateForDay(parsed: Pick<ParsedDay, 'weekday' | 'month' | 'day'>, openDates: string[], today: string): DayDate {
  if (parsed.month && parsed.day) {
    const year = Number(today.slice(0, 4));
    const candidates = [year - 1, year, year + 1]
      .map((y) => `${y}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`)
      .filter(isDateKey);
    if (candidates.length === 0) return { date: '', warning: `${parsed.month}/${parsed.day} is not a real date` };
    const dist = (d: string) => Math.abs(Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`));
    const date = candidates.sort((a, b) => dist(a) - dist(b))[0];
    const warnings: string[] = [];
    if (weekdayIndex(date) !== parsed.weekday) warnings.push(`${parsed.month}/${parsed.day} is a ${WEEKDAY_NAMES[weekdayIndex(date)]}, not a ${WEEKDAY_NAMES[parsed.weekday]}. Using the date.`);
    if (date < today) warnings.push('This date has passed.');
    else if (!openDates.includes(date)) warnings.push('This day is not switched on for the Food Menu in Manage Days.');
    return { date, ...(warnings.length ? { warning: warnings.join(' ') } : {}) };
  }
  const next = [...openDates].sort().find((d) => d > today && weekdayIndex(d) === parsed.weekday);
  if (next) return { date: next };
  return { date: '', warning: `No ${WEEKDAY_NAMES[parsed.weekday]} after today is switched on for the Food Menu in Manage Days.` };
}

// ---------- name matching ----------

const SIZE_RE = /\b\d+(\.\d+)?\s*(oz|ounce|ounces|lb|lbs|pc|pcs|piece|pieces|ml|g|gm|kg)\b|\b\d\/\d\s*(lb|lbs)\b/g;

/** lower case, no accents, & = and, spl = special, sizes and punctuation removed */
export function normalizeName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bw\//g, 'with ')
    .replace(SIZE_RE, ' ')
    .replace(/\bnon[\s-]*veg(etarian)?\b/g, 'nonveg')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(spl|spcl|spec)\b/g, 'special')
    .replace(/\bveg\b/g, 'vegetable')
    .replace(/\s+/g, ' ')
    .trim();
}

/** spelling-tolerant key for a word: paneer = panir, chana = channa, dhal = dal, mattar = matar */
function soundKey(word: string): string {
  return word
    .replace(/ph/g, 'f')
    .replace(/ee|ea/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/([bcdgjkpt])h/g, '$1')
    .replace(/(.)\1+/g, '$1');
}

/** "chkn" written for "chicken": a vowel-less short form whose letters appear in order in the word */
function isShortForm(short: string, word: string): boolean {
  if (short.length < 3 || /[aeiou]/.test(short) || short.length >= word.length) return false;
  let i = 0;
  for (const ch of word) if (ch === short[i]) i++;
  return i === short.length && word[0] === short[0];
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const ka = soundKey(a);
  const kb = soundKey(b);
  if (ka && ka === kb) return 0.95;
  if (isShortForm(a, b)) return 0.86;
  const longest = Math.max(a.length, b.length);
  const r = 1 - levenshtein(a, b) / longest;
  const rk = ka && kb ? 1 - levenshtein(ka, kb) / Math.max(ka.length, kb.length) : 0;
  return Math.max(r, rk * 0.92);
}

function bigrams(s: string): Map<string, number> {
  const out = new Map<string, number>();
  const t = s.replace(/ /g, '');
  for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
  return out;
}

function bigramDice(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  let total = 0;
  A.forEach((v) => (total += v));
  B.forEach((v) => (total += v));
  if (total === 0) return a === b ? 1 : 0;
  let both = 0;
  A.forEach((v, k) => (both += Math.min(v, B.get(k) ?? 0)));
  return (2 * both) / total;
}

/** 0..1: how well a typed line matches an item name. */
export function nameScore(typed: string, name: string): number {
  const a = normalizeName(typed);
  const b = normalizeName(name);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const aw = a.split(' ');
  const bw = b.split(' ');
  if (aw.map(soundKey).join(' ') === bw.map(soundKey).join(' ')) return 0.97;
  const best = aw.map((w) => Math.max(...bw.map((x) => wordSimilarity(w, x))));
  const matched = best.reduce((s, v) => s + (v >= 0.75 ? v : 0), 0);
  const wordDice = (2 * matched) / (aw.length + bw.length);
  let score = 0.6 * wordDice + 0.4 * bigramDice(a, b);
  // every typed word is in the name ("Rajma" for "Rajma Masala"): a good but not certain match
  if (best.every((v) => v >= 0.85)) {
    const avg = best.reduce((x, v) => x + v, 0) / best.length;
    score = Math.max(score, 0.68 + 0.14 * avg + 0.1 * (aw.length / bw.length));
  }
  return Math.min(score, 0.99);
}

export interface MatchCandidate {
  _id: string;
  name: string;
}

export type MatchLevel = 'sure' | 'check' | 'none';

/** the weekday a text names ("Veg Combo (Our Bestseller for Thursday)" -> 4), or null */
export function weekdayIn(text: string): number | null {
  for (const w of text.toLowerCase().split(/[^a-z]+/)) {
    if (w.length >= 6 && WEEKDAY_BY_WORD.has(w)) return WEEKDAY_BY_WORD.get(w)!;
  }
  return null;
}

/** picker search: every typed word somewhere in the name, any order ("veg combo thursday") */
export function pickerMatches(name: string, input: string): boolean {
  const n = normalizeName(name);
  return normalizeName(input).split(' ').filter(Boolean).every((w) => n.includes(w));
}

export interface LineMatch {
  typed: string;
  /** best item, or null when nothing is close */
  itemId: string | null;
  level: MatchLevel;
  score: number;
  /** next best items for the picker (best first) */
  options: Array<{ _id: string; name: string; score: number }>;
}

export const SURE_SCORE = 0.9;
export const CHECK_SCORE = 0.62;

/**
 * Best item for one typed line. `preferIds` (items of this category) win a near tie.
 * sure = exact or nearly; check = probably, please look; none = nothing close enough (left unticked).
 */
export function matchLine(typed: string, items: MatchCandidate[], preferIds: Set<string> = new Set(), weekday?: number): LineMatch {
  const typedDay = weekdayIn(typed);
  const scored = items
    .map((it) => {
      let score = nameScore(typed, it.name) + (preferIds.has(it._id) ? 0.04 : 0);
      // retired items ("DECOMM_Chole Bhature Combo") lose to the live one with the same name
      if (/^\s*decomm/i.test(it.name) && !/decomm/i.test(typed)) score -= 0.1;
      // "Veg combo" under Thursday: the item named for Thursday, not the Wednesday one
      const named = weekdayIn(it.name);
      if (weekday !== undefined && typedDay === null && named !== null) score += named === weekday ? 0.08 : -0.08;
      return { _id: it._id, name: it.name, score };
    })
    .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name));
  const options = scored.slice(0, 6).map((o) => ({ ...o, score: Math.min(1, o.score) }));
  const top = options[0];
  if (!top || top.score < CHECK_SCORE) return { typed, itemId: null, level: 'none', score: top?.score ?? 0, options };
  const second = options[1];
  const close = second && top.score < 1 && top.score - second.score < 0.04;
  const level: MatchLevel = top.score >= SURE_SCORE && !close ? 'sure' : 'check';
  return { typed, itemId: top._id, level, score: top.score, options };
}

export type ImportMode = 'replace' | 'add';

/**
 * The day lists after the import. replace: the day keeps only its locked rows, then the imported items in pasted order.
 * add: the imported items go after what the day already has. Other days are untouched; an item is never listed twice.
 */
export function applyMenuImport(
  value: Array<{ day: string; items: string[] }>,
  assignments: Array<{ date: string; itemIds: string[] }>,
  mode: ImportMode,
  lockedIds: Set<string>,
): Array<{ day: string; items: string[] }> {
  const next = value.map((v) => ({ day: v.day, items: [...v.items] }));
  for (const a of assignments) {
    if (!a.date) continue;
    let entry = next.find((v) => v.day === a.date);
    if (!entry) {
      entry = { day: a.date, items: [] };
      next.push(entry);
    }
    const start = mode === 'replace' ? entry.items.filter((id) => lockedIds.has(id)) : entry.items;
    const items = [...start];
    for (const id of a.itemIds) if (!items.includes(id)) items.push(id);
    entry.items = items;
  }
  return next;
}

