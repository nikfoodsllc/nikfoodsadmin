/**
 * Catering: the request form customers fill in on www.nikfoods.com/catering, and the checks on their answers.
 * This file is copied as-is in both repos (livesite src/lib/catering.ts, admin src/utils/catering.ts): keep them the same.
 *
 * The form lives in the DB (collection cateringForm, one document _id 'main'); until the team saves it, DEFAULT_CATERING_FORM is used.
 * Its menu items are free text: they are NOT the website's food items.
 * A request stores a copy of every question with its answer, so editing the form later never changes old requests.
 */

/**
 * address = one line, typed or picked from the Google address lookup (the same one the website's address form uses);
 * time = a time of day, stored as HH:MM (24-hour), shown as 6:30 PM; a time question right after a date question shares its box.
 */
export type CateringQuestionType = 'date' | 'time' | 'text' | 'address' | 'paragraph' | 'choice';
export const CATERING_QUESTION_TYPES: CateringQuestionType[] = ['date', 'time', 'text', 'address', 'paragraph', 'choice'];
/** questions whose answer is also shown in the admin list */
export type CateringRole = 'eventDate' | 'eventTime' | 'service' | 'guests' | 'location';

export interface CateringQuestion {
  id: string;
  type: CateringQuestionType;
  label: string;
  /** small grey line under the label */
  help?: string;
  required: boolean;
  /** choice questions only */
  options?: string[];
  /** choice questions: most picks allowed (1 = pick one); empty = any number */
  maxPicks?: number | null;
  role?: CateringRole;
  /** choice questions: the choices come from the Catering Menu (items of this section), not from `options` */
  fromMenu?: boolean;
  /** filled in when the menu is applied: veg / non-veg mark per option (customer page) */
  optionMarks?: Record<string, MenuMark>;
}

export type MenuMark = 'veg' | 'nonveg';

/** One item of the Catering Menu (Admin > Catering > Menu). Prices are for the team only (never sent to the customer page). */
export interface CateringMenuItem {
  id: string;
  name: string;
  /** the form question (menu section) it belongs to */
  questionId: string;
  mark: MenuMark | null;
  /** "tray", "pcs", "person"... */
  unit: string;
  /** price for one unit, dollars; null = not priced yet */
  price: number | null;
  available: boolean;
  sequence: number;
}

/** which contact boxes must be filled (the boxes are always shown); phone or email must stay required */
export interface CateringContactRules {
  name: boolean;
  phone: boolean;
  email: boolean;
}

export interface CateringForm {
  title: string;
  intro: string;
  contact: CateringContactRules;
  questions: CateringQuestion[];
}

export const DEFAULT_CONTACT_RULES: CateringContactRules = { name: true, phone: true, email: true };

/** the contact rules of a saved form (older saves without them: all required) */
export function contactRulesOf(form: Partial<CateringForm>): CateringContactRules {
  const c = form.contact;
  if (!c || typeof c !== 'object') return { ...DEFAULT_CONTACT_RULES };
  const rules = { name: c.name === true, phone: c.phone === true, email: c.email === true };
  if (!rules.phone && !rules.email) rules.phone = true;
  return rules;
}

export interface CateringContact {
  name: string;
  phone: string;
  email: string;
}

export interface CateringAnswer {
  questionId: string;
  label: string;
  type: CateringQuestionType;
  /** the choices the customer saw (choice questions) */
  options?: string[];
  role?: CateringRole;
  /** text for date/text/paragraph ('' when skipped), the picked options for choice */
  value: string | string[];
}

export const CATERING_STATUSES = ['new', 'contacted', 'confirmed', 'completed', 'cancelled'] as const;
export type CateringStatus = (typeof CATERING_STATUSES)[number];
/** a stored status the screens can show (an old 'quoted' from the first release reads as contacted) */
export const statusOf = (value: unknown): CateringStatus => (CATERING_STATUSES.includes(value as CateringStatus) ? (value as CateringStatus) : value === 'quoted' ? 'contacted' : 'new');
export const CATERING_STATUS_LABEL: Record<CateringStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** One line of the final, agreed catering order. Free text: not linked to the food menu. */
export interface CateringItem {
  name: string;
  quantity: number;
  /** "tray", "pcs", "person"... */
  unit: string;
  /** price for one unit, dollars; null = not priced yet */
  price: number | null;
  note: string;
}

export const LIMITS = {
  title: 80,
  intro: 1500,
  label: 160,
  help: 200,
  option: 120,
  options: 60,
  questions: 60,
  text: 200,
  paragraph: 2000,
  name: 80,
  email: 120,
  itemName: 120,
  unit: 30,
  itemNote: 200,
  items: 100,
  notes: 4000,
} as const;

const q = (id: string, type: CateringQuestionType, label: string, extra: Partial<CateringQuestion> = {}): CateringQuestion => ({
  id,
  type,
  label,
  required: false,
  ...extra,
});
const pick = (id: string, label: string, maxPicks: number | null, options: string[], help?: string): CateringQuestion =>
  q(id, 'choice', label, { options, maxPicks, fromMenu: true, ...(help ? { help } : {}) });

/** The team's Google Form (Dec 2026), question for question. */
export const DEFAULT_CATERING_FORM: CateringForm = {
  title: 'Catering',
  intro:
    'Fresh • Flavorful • Memorable\n\nMorning, afternoon or evening, we’ll take care of it. Pick what you’d love to serve your guests and we’ll curate the menu with you.',
  contact: { ...DEFAULT_CONTACT_RULES },
  questions: [
    q('event-date', 'date', 'Event date', { required: true, role: 'eventDate' }),
    q('event-time', 'time', 'Event time', { required: true, role: 'eventTime' }),
    { ...pick('service', 'Delivery or pickup', 1, ['Delivery', 'Pickup', 'Undecided']), required: true, role: 'service', fromMenu: false },
    q('guests', 'paragraph', 'Guest count', { required: true, role: 'guests', help: 'Adults, kids under 12, veg and non-veg eaters' }),
    q('location', 'address', 'Delivery location', { role: 'location', help: 'Zip code works' }),
    pick('appetizers-veg', 'Appetizers (Vegetarian)', 4, [
      'Veg Railway Cutlets (Heart Shaped)',
      "Hariyali Kebab (bite size tender kebab's)",
      'Paneer Tikka Rolls (Can be cut in half)',
      'Mumbai Vada Pav',
      'Desi Aloo Tikki Burgers (Can be cut in half)',
      'Paneer Tikka Sliders (Hot favorites)',
      "Paneer Thecha Tikkis (very unique 'Melt in your mouth' kebab's)",
      'Schezwan Cheese Corn Sliders',
      'Kathal Ke Galouti Kebab (Our latest offering and very unique)',
      'Crispy Corn Bites (Kid friendly)',
      'Aloo Puff Patties (Pretty filling per person)',
      'Paneer Puff Patties (Pretty filling per person)',
      'Mushroom Puff Patties (Pretty filling per person)',
      'Egg Puff Patties',
      'Jaipuri Aloo Pyaaz ki Kachori (Comes with signature tamarind/cilantro chatni)',
      'Khasta Dal Ki Kachori (Can be paired with Raseele aloo ki sabzi)',
      'Punjabi Samosa',
      'Khaman Dhokla',
      'Gobhi 65 (These are heavy snack)',
    ]),
    pick('chaat', 'Chatpati Chaat n Street Food', 2, [
      'Peanut Corn Chaat (Hot favorites)',
      'Avocado Bhel Puri',
      'Pani Puri (Comes with Khatta Meetha Paani and Spiced Aloo Chana Fillings)',
      'Samosa Chaat',
      'Aloo Tikki Chaat',
      'Dahi Bhalla Chaat',
      'Raam Ladoo (Moong Dal fritters served with shredded raddish n Chatni)',
      'Delhi ke Chole Bhature',
      'Amritsari Chole with Stuffed Kulche',
      'Matar ki Chaat with kulche',
      'Pav Bhaji',
      'Punjabi Poori Aloo with aam ka achaar',
      'Makki Roti n Sarson ka Saag',
    ]),
    pick('indo-chinese', 'Indo Chinese (Vegetarian)', 1, [
      'Gobhi Manchurian (These are heavy snacks)',
      'Veg Garlic Noodles',
      'Veg Fried Rice',
      'Veg Manchurian',
      'Chilli Paneer',
    ]),
    pick('appetizers-nonveg', 'Non-Vegetarian Snacks/Appetizers', 4, [
      'Chicken Bun Kebab',
      'Chicken Tikka Rolls (Can be cut in half)',
      'Chicken Seekh Kebab',
      "Chapli Kebab (these are massive kebab's - Peshawri Style)",
      'Chicken Shami kebab',
      'Chicken Sheesh Kebab (Stir fry seekh kebab with bell peppers n onions)',
      'Chicken 65 (hot favorites)',
      'Tandoori Chicken Sliders (hot favorites)',
      'Afghani Chicken Drumstick/Tandoori/Hariyali',
      'Fish Pakora',
      'Amritsari Fish (Hot favourite)',
    ]),
    pick('biryani', "Biryani's", 1, ['Chicken Biryani', 'Mutton Biryani (Hot favorite)', 'Veg Biryani', 'Veg Paneer Biryani', 'Mumbai Tawa Pulao (Hot favorites)'], 'Served with raita'),
    pick('kids', 'Kids Party Menu', null, ['Veg Noodles', 'White Sauce Pasta', 'Red Sauce Pasta', 'Crispy Veggie Bites', 'Heart Shaped Veg. Cutlets', 'Chicken Nuggets'], 'Caters to adults too'),
    pick('beverages', 'Beverages & Drinks', 1, ['Aam Panna', 'Badam Thandai', 'Badam Milk', 'Masala Lemon Shikanji', 'Mango Lassi']),
    pick('main-veg', 'Main Course (Veg)', 2, [
      'Dal Makhni',
      'Kadhi Pakora',
      'Amritsari Chole',
      'Methi Malai Matar',
      'Paneer Makhni',
      'Shahi Paneer',
      'Methi Malai Paneer',
      'Kadhai Paneer',
      'Paneer Lababdar',
      'Chilli Paneer',
      'Paneer 65',
      'Palak Paneer',
      'Dhaba Style Matar Paneer',
      'Achaari Bhindi',
      'Kurkuri Bhindi (our signature dish)',
      'Mughlai Matar Mushroom',
      'Masala Gobhi Aloo',
      'Kadhai Veg',
      'Veg Korma',
      'Chatpate sookhe kale chane',
      'Achaari Paneer',
      'Malai Kofta (Red/White Gravy)',
    ]),
    pick('main-nonveg', 'Main Course (Non-Veg)', 2, [
      'Butter Chicken',
      'Chicken Rogan Josh',
      'Bhuna Masala Chicken',
      'Kadhai Chicken',
      'Saag wala Murgh',
      'Saag Meat (hot favourite)',
      'Mutton Handi',
      'Champaram Mutton (hot favourite)',
      'Achaari Chicken',
      'Methi Malai Chicken',
    ]),
    pick('brunch', 'Brunch Special Paranthe', null, [
      'Paneer Parantha',
      'Aloo Parantha',
      'Mooli Parantha',
      'Gobhi Parantha',
      'Pyaaz Ka Parantha (hot favorites)',
      'Dal Methi Parantha',
      'Veg. Poha',
      'Veg. Vermicilli Pulao',
    ]),
    pick('staples', 'Staples', null, ['Garlic Naan', 'Plain Naan', 'Stuffed Kulche', 'Plain Kulche', "Poori's", "Makki Roti's", 'Jeera Rice', 'Quinoa Rice']),
    pick('raita', 'Raita', 1, ['Boondi Raita', 'Dahi Tadka', 'Mix Veg Raita', 'Mint Cucumber Raita']),
    pick('desserts', 'Desserts', 1, ['Moong Dal Halwa', 'Paan Gulkand Roll', 'Gajar Halwa', 'Kesar Rasmalai', 'Mango Fruit Cream', 'Fruit Cream', 'Phirni', 'Gulab Jamun', 'Jalebi Rabri (hot favorite)']),
    pick('serving', 'Serving requirements', null, ['Serving Spoons', 'Serving Tongs', 'Disposable Cutlery', 'Plates & Cups']),
    q('notes', 'paragraph', 'Anything else?'),
  ],
};

// ---------- small cleaners ----------

/** one line: no line breaks or repeated spaces, cut to max */
export function cleanLine(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** several lines kept (at most 2 empty lines in a row), cut to max */
export function cleanBlock(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

export const isEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
/** US phone to 10 digits (a leading 1 is dropped); null when it is not 10 digits */
export function cleanPhone(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}
export const formatPhone = (digits: string): string =>
  /^\d{10}$/.test(digits) ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : digits;

/** YYYY-MM-DD that is a real calendar day */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** "Sat, Dec 20, 2026" from YYYY-MM-DD ('' stays '') */
export function formatDay(value: string): string {
  if (!isDay(value)) return value;
  return new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** HH:MM, 24-hour */
export const isTime = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** "6:30 PM" from HH:MM ('' stays '') */
export function formatTime(value: string): string {
  if (!isTime(value)) return value;
  const [h, m] = value.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Pick up to 4" / "Pick one" / '' */
export function pickHint(question: Pick<CateringQuestion, 'type' | 'maxPicks'>): string {
  if (question.type !== 'choice' || !question.maxPicks) return '';
  return question.maxPicks === 1 ? 'Pick one' : `Pick up to ${question.maxPicks}`;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'question';

// ---------- the form (saved by the admin) ----------

/**
 * Cleans a form sent by the admin. Returns the cleaned form, or a message about the first problem.
 * Question ids are kept when valid and unique (old requests refer to them); new questions get one from their label.
 */
export function cleanCateringForm(raw: unknown): { ok: true; form: CateringForm } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'The form is missing.' };
  const r = raw as Record<string, unknown>;
  const title = cleanLine(r.title, LIMITS.title);
  if (!title) return { ok: false, error: 'Give the page a title.' };
  const intro = cleanBlock(r.intro, LIMITS.intro);
  const c = (r.contact && typeof r.contact === 'object' ? r.contact : {}) as Record<string, unknown>;
  const contact: CateringContactRules = { name: c.name === true, phone: c.phone === true, email: c.email === true };
  if (!contact.phone && !contact.email) return { ok: false, error: 'Keep phone or email required, so the team can reach the customer.' };
  if (!Array.isArray(r.questions) || r.questions.length === 0) return { ok: false, error: 'Add at least one question.' };
  if (r.questions.length > LIMITS.questions) return { ok: false, error: `Use at most ${LIMITS.questions} questions.` };
  const ids = new Set<string>();
  const roles = new Set<CateringRole>();
  const questions: CateringQuestion[] = [];
  for (const [index, item] of r.questions.entries()) {
    const at = `Question ${index + 1}`;
    if (!item || typeof item !== 'object') return { ok: false, error: `${at} is empty.` };
    const x = item as Record<string, unknown>;
    const type = x.type as CateringQuestionType;
    if (!CATERING_QUESTION_TYPES.includes(type)) return { ok: false, error: `${at} has an unknown type.` };
    const label = cleanLine(x.label, LIMITS.label);
    if (!label) return { ok: false, error: `${at} needs a question.` };
    let id = typeof x.id === 'string' && /^[a-z0-9-]{1,40}$/.test(x.id) ? x.id : slug(label);
    if (ids.has(id)) {
      let n = 2;
      while (ids.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    ids.add(id);
    const question: CateringQuestion = { id, type, label, required: x.required === true };
    const help = cleanLine(x.help, LIMITS.help);
    if (help) question.help = help;
    const role = x.role as CateringRole;
    if (
      (role === 'eventDate' && type === 'date') ||
      (role === 'eventTime' && type === 'time') ||
      (role === 'service' && type === 'choice') ||
      ((role === 'guests' || role === 'location') && type !== 'choice' && type !== 'date' && type !== 'time')
    ) {
      if (!roles.has(role)) {
        roles.add(role);
        question.role = role;
      }
    }
    if (type === 'choice' && x.fromMenu === true && x.role !== 'service') {
      // a Catering Menu section: its choices live in the menu; the options stored here are only the starting list
      question.fromMenu = true;
      const seen = new Set<string>();
      question.options = (Array.isArray(x.options) ? x.options : [])
        .map((o) => cleanLine(o, LIMITS.option))
        .filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()))
        .slice(0, LIMITS.options);
      const max = Number(x.maxPicks);
      question.maxPicks = x.maxPicks === null || x.maxPicks === undefined || x.maxPicks === '' || !Number.isInteger(max) || max <= 0 ? null : max;
    } else if (type === 'choice') {
      const seen = new Set<string>();
      const options: string[] = [];
      for (const o of Array.isArray(x.options) ? x.options : []) {
        const text = cleanLine(o, LIMITS.option);
        if (text && !seen.has(text.toLowerCase())) {
          seen.add(text.toLowerCase());
          options.push(text);
        }
      }
      if (options.length === 0) return { ok: false, error: `“${label}” needs at least one option.` };
      if (options.length > LIMITS.options) return { ok: false, error: `“${label}” has more than ${LIMITS.options} options.` };
      question.options = options;
      const max = Number(x.maxPicks);
      question.maxPicks = x.maxPicks === null || x.maxPicks === undefined || x.maxPicks === '' || !Number.isInteger(max) || max <= 0 ? null : Math.min(max, options.length);
    }
    questions.push(question);
  }
  return { ok: true, form: { title, intro, contact, questions } };
}

// ---------- the Catering Menu ----------

const NONVEG_WORDS = /\b(chicken|mutton|lamb|goat|fish|egg|eggs|prawn|prawns|shrimp|meat|keema|murgh)\b/i;

/** Starting veg / non-veg mark: non-veg when the section or the item says so, otherwise veg (the team can change it). */
export function guessMark(sectionLabel: string, itemName: string): MenuMark {
  if (NONVEG_WORDS.test(itemName)) return 'nonveg';
  if (/non[-\s]?veg/i.test(sectionLabel) && !/\b(paneer|veg|aloo|dal)\b/i.test(itemName)) return 'nonveg';
  return 'veg';
}

/** The first Catering Menu, made from the form's menu sections (their typed choices), in form order. */
export function seedMenuItems(form: CateringForm): Array<Omit<CateringMenuItem, 'id'>> {
  const out: Array<Omit<CateringMenuItem, 'id'>> = [];
  for (const question of form.questions) {
    if (question.type !== 'choice' || !question.fromMenu) continue;
    (question.options ?? []).forEach((name, index) => {
      out.push({ name, questionId: question.id, mark: guessMark(question.label, name), unit: '', price: null, available: true, sequence: index });
    });
  }
  return out;
}

/** Checks a menu item sent by the admin (the section must be a menu section of the form). */
export function cleanMenuItem(
  raw: unknown,
  form: CateringForm
): { ok: true; item: Omit<CateringMenuItem, 'id' | 'sequence'> } | { ok: false; error: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = cleanLine(r.name, LIMITS.option);
  if (name.length < 2) return { ok: false, error: 'Give the item a name.' };
  const section = form.questions.find((qq) => qq.id === r.questionId && qq.type === 'choice' && qq.fromMenu);
  if (!section) return { ok: false, error: 'Pick a menu section.' };
  const price = parseMoney(r.price);
  if (price === undefined) return { ok: false, error: 'Enter a price like 45 or 45.50.' };
  const mark = r.mark === 'veg' || r.mark === 'nonveg' ? r.mark : null;
  return { ok: true, item: { name, questionId: section.id, mark, unit: cleanLine(r.unit, LIMITS.unit), price, available: r.available !== false } };
}

/**
 * The form customers see: each menu section's choices are its available Catering Menu items (in menu order, with veg / non-veg
 * marks); a section with no available item is left out. `menuStarted` false = the menu was never set up yet: the sections keep
 * their typed choices.
 * Prices are never copied into the form.
 */
export function applyMenu(form: CateringForm, items: CateringMenuItem[], menuStarted: boolean): CateringForm {
  if (!menuStarted) return form;
  return {
    ...form,
    questions: form.questions.flatMap((question) => {
      if (question.type !== 'choice' || !question.fromMenu) return [question];
      const mine = items.filter((i) => i.questionId === question.id && i.available).sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name));
      const options = [...new Set(mine.map((i) => i.name))];
      const optionMarks: Record<string, MenuMark> = {};
      for (const i of mine) if (i.mark) optionMarks[i.name] = i.mark;
      // a section with nothing available is left off the page
      if (options.length === 0) return [];
      return [{ ...question, options, optionMarks, maxPicks: question.maxPicks ? Math.min(question.maxPicks, options.length) : null }];
    }),
  };
}

// ---------- a customer's answers ----------

export interface CleanedRequest {
  contact: CateringContact;
  answers: CateringAnswer[];
  /** YYYY-MM-DD from the event date question ('' when none) */
  eventDate: string;
}

/** how an answer reads (date "Sat, Jan 16, 2027", time "6:30 PM", picks joined) */
export function answerText(a: Pick<CateringAnswer, 'type' | 'value'>): string {
  if (Array.isArray(a.value)) return a.value.join(', ');
  if (a.type === 'date') return formatDay(a.value);
  if (a.type === 'time') return formatTime(a.value);
  return a.value;
}

/**
 * Checks what a customer sent against the current form. Unknown questions are ignored, picks must be options of the question,
 * required questions need an answer and a choice cannot have more picks than allowed. `today` (YYYY-MM-DD, Pacific) refuses past event dates.
 */
export function cleanCateringRequest(
  form: CateringForm,
  raw: unknown,
  today: string
): { ok: true; request: CleanedRequest } | { ok: false; error: string; field?: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Nothing was sent.' };
  const r = raw as Record<string, unknown>;
  const contactRaw = (r.contact && typeof r.contact === 'object' ? r.contact : {}) as Record<string, unknown>;
  const rules = contactRulesOf(form);
  // a box that is not required may stay empty, but what is typed must still be valid
  const name = cleanLine(contactRaw.name, LIMITS.name);
  if (name.length < (rules.name ? 2 : name ? 2 : 0)) return { ok: false, error: 'Enter your name.', field: 'name' };
  const phoneText = typeof contactRaw.phone === 'string' || typeof contactRaw.phone === 'number' ? String(contactRaw.phone).trim() : '';
  const phone = phoneText ? cleanPhone(phoneText) : '';
  if (phone === null || (rules.phone && !phone)) return { ok: false, error: 'Enter a 10-digit phone number.', field: 'phone' };
  const email = cleanLine(contactRaw.email, LIMITS.email).toLowerCase();
  if ((email && !isEmail(email)) || (rules.email && !email)) return { ok: false, error: 'Enter a valid email.', field: 'email' };
  if (!phone && !email) return { ok: false, error: 'Enter a phone number or an email.', field: 'phone' };

  const given = (r.answers && typeof r.answers === 'object' ? r.answers : {}) as Record<string, unknown>;
  const answers: CateringAnswer[] = [];
  let eventDate = '';
  for (const question of form.questions) {
    const value = given[question.id];
    const base = { questionId: question.id, label: question.label, type: question.type, ...(question.role ? { role: question.role } : {}) };
    if (question.type === 'choice') {
      const options = question.options ?? [];
      const picked = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : typeof value === 'string' ? [value] : [];
      const chosen = options.filter((o) => picked.includes(o));
      if (question.required && chosen.length === 0) return { ok: false, error: `Pick at least one: ${question.label}.`, field: question.id };
      if (question.maxPicks && chosen.length > question.maxPicks) {
        return { ok: false, error: `${question.label}: pick up to ${question.maxPicks}.`, field: question.id };
      }
      answers.push({ ...base, options, value: chosen });
      continue;
    }
    let text = question.type === 'paragraph' ? cleanBlock(value, LIMITS.paragraph) : cleanLine(value, LIMITS.text);
    if (question.type === 'time' && text && !isTime(text)) return { ok: false, error: `${question.label}: pick a time.`, field: question.id };
    if (question.type === 'date' && text) {
      if (!isDay(text)) return { ok: false, error: `${question.label}: pick a date.`, field: question.id };
      if (text < today) return { ok: false, error: `${question.label}: pick a date from today on.`, field: question.id };
    }
    if (question.required && !text) return { ok: false, error: `${question.label} is needed.`, field: question.id };
    if (question.type === 'date' && !isDay(text)) text = '';
    if (question.role === 'eventDate') eventDate = text;
    answers.push({ ...base, value: text });
  }
  return { ok: true, request: { contact: { name, phone, email }, answers, eventDate } };
}

/** the answer with this role, as one line ('' when none) */
export function answerByRole(answers: CateringAnswer[], role: CateringRole): string {
  const a = answers.find((x) => x.role === role);
  if (!a) return '';
  return answerText(a).replace(/\s*\n+\s*/g, ' · ');
}

/** every menu pick, in form order: [{ section, item }] (not the Delivery or pickup answer) */
export function pickedItems(answers: CateringAnswer[]): Array<{ section: string; item: string }> {
  // Delivery / Pickup is a choice question but not food
  return answers.flatMap((a) => (a.type === 'choice' && a.role !== 'service' && Array.isArray(a.value) ? a.value.map((item) => ({ section: a.label, item })) : []));
}

// ---------- the agreed order (admin) ----------

/** money text to dollars (2 decimals); null for empty; undefined for junk */
export function parseMoney(value: unknown): number | null | undefined {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? Math.round(value * 100) / 100 : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[$,\s]/g, '');
  if (!text) return null;
  if (!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(text)) return undefined;
  const n = Number(text);
  return n <= 1_000_000 ? Math.round(n * 100) / 100 : undefined;
}

/** Cleans the agreed items sent by the admin; empty lines (no name) are dropped. */
export function cleanCateringItems(raw: unknown): { ok: true; items: CateringItem[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'Items are missing.' };
  const items: CateringItem[] = [];
  for (const [index, x] of raw.entries()) {
    const row = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const name = cleanLine(row.name, LIMITS.itemName);
    if (!name) continue;
    const quantity = Number(row.quantity === '' || row.quantity === undefined ? 1 : row.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000 || Math.round(quantity * 100) !== quantity * 100) {
      return { ok: false, error: `Line ${index + 1} (${name}): quantity must be a number above 0.` };
    }
    const price = parseMoney(row.price);
    if (price === undefined) return { ok: false, error: `Line ${index + 1} (${name}): enter a price like 45 or 45.50.` };
    items.push({ name, quantity, unit: cleanLine(row.unit, LIMITS.unit), price, note: cleanLine(row.note, LIMITS.itemNote) });
  }
  if (items.length > LIMITS.items) return { ok: false, error: `Use at most ${LIMITS.items} items.` };
  return { ok: true, items };
}

export const lineTotal = (item: Pick<CateringItem, 'quantity' | 'price'>): number | null =>
  item.price === null ? null : Math.round(item.quantity * item.price * 100) / 100;

/** sum of the priced lines, and how many lines still have no price */
export function itemsTotal(items: Array<Pick<CateringItem, 'quantity' | 'price'>>): { total: number; unpriced: number } {
  let cents = 0;
  let unpriced = 0;
  for (const item of items) {
    const t = lineTotal({ quantity: item.quantity, price: item.price ?? null });
    if (t === null) unpriced += 1;
    else cents += Math.round(t * 100);
  }
  return { total: cents / 100, unpriced };
}

export const formatMoney = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Where a catering request's address goes in Create Offline Order: "123 Main St, Redmond, WA 98052, USA" -> street, city, zip;
 * a bare zip code -> zip only. Anything else stays in the street box for the admin to fix.
 */
export function splitCateringAddress(text: string): { street: string; city: string; zip: string } {
  const t = cleanLine(text, LIMITS.text);
  if (/^\d{5}(-\d{4})?$/.test(t)) return { street: '', city: '', zip: t };
  const parts = t.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length && /^(usa|us|united states)$/i.test(parts[parts.length - 1])) parts.pop();
  const zipPart = parts.length ? parts[parts.length - 1].match(/^(?:[A-Za-z]{2}\s+)?(\d{5}(?:-\d{4})?)$/) : null;
  if (zipPart && parts.length >= 3) return { street: parts.slice(0, -2).join(', '), city: parts[parts.length - 2], zip: zipPart[1] };
  const anyZip = t.match(/\b(\d{5})(?:-\d{4})?\b/);
  return { street: t, city: '', zip: anyZip ? anyZip[1] : '' };
}

/**
 * An admin's edit of a request's answers: the stored question list stays (labels, types, options), only the values change.
 * Picks must still be options of that question; limits are not enforced here (the team may agree on more).
 */
export function applyAnswerEdits(stored: CateringAnswer[], raw: unknown): { ok: true; answers: CateringAnswer[]; eventDate: string } | { ok: false; error: string } {
  const given = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  let eventDate = '';
  const answers: CateringAnswer[] = [];
  for (const a of stored) {
    const has = Object.prototype.hasOwnProperty.call(given, a.questionId);
    const value = given[a.questionId];
    let next: string | string[] = a.value;
    if (has) {
      if (a.type === 'choice') {
        const picked = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
        next = (a.options ?? []).filter((o) => picked.includes(o));
      } else if (a.type === 'paragraph') next = cleanBlock(value, LIMITS.paragraph);
      else next = cleanLine(value, LIMITS.text);
      if (a.type === 'date' && next && !isDay(next as string)) return { ok: false, error: `${a.label}: pick a date.` };
    }
    if (a.role === 'eventDate' && typeof next === 'string') eventDate = next;
    answers.push({ ...a, value: next });
  }
  return { ok: true, answers, eventDate };
}
