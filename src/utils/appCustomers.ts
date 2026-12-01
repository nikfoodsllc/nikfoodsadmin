/** The Notifications page's "App customers" list: the shape the customer site sends, and the search / filter / wording used on screen. */

/** Allowed = a phone can get notifications; denied = said No (or switched them off in the phone's Settings); notAsked = never answered. */
export type AppPermission = 'allowed' | 'denied' | 'notAsked';

export interface AppPhone {
  permission: AppPermission;
  platform: string;
  deviceName: string;
  appVersion: string;
  lastSeenAt: string | null;
  firstSeenAt: string | null;
}

export interface AppCustomer {
  userId: string;
  name: string;
  email: string;
  phone: string;
  phones: AppPhone[];
  lastSeenAt: string | null;
  permission: AppPermission;
  orders: boolean;
  menuSwitch: boolean;
  menuSubscribed: boolean;
  reminders: boolean;
}

export interface AppCounts {
  customers: number;
  allowed: number;
  denied: number;
  notAsked: number;
  phones: number;
  orders: number;
  menu: number;
  reminders: number;
  allOff: number;
}

export type AppFilter = 'all' | 'allowed' | 'denied' | 'notAsked' | 'ordersOff' | 'menuOff' | 'remindersOn' | 'allOff';

export const APP_FILTERS: Array<{ key: AppFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'allowed', label: 'Allowed' },
  { key: 'denied', label: 'Said No' },
  { key: 'notAsked', label: 'Not turned on' },
  { key: 'ordersOff', label: 'Order updates off' },
  { key: 'menuOff', label: 'Menu alerts off' },
  { key: 'remindersOn', label: 'Cart reminders on' },
  { key: 'allOff', label: 'Everything off' },
];

/** Which app a phone runs: 'android', otherwise the iPhone app (phones from before Android sent 'ios' or nothing). */
export const phonePlatform = (p: Pick<AppPhone, 'platform'>): 'ios' | 'android' => (p.platform === 'android' ? 'android' : 'ios');

/** The apps a customer uses, iPhone first (a customer can have both). */
export function platformsOf(c: Pick<AppCustomer, 'phones'>): Array<'ios' | 'android'> {
  const set = new Set(c.phones.map(phonePlatform));
  return (['ios', 'android'] as const).filter((p) => set.has(p));
}

export type PlatformFilter = 'all' | 'ios' | 'android';
export const PLATFORM_FILTERS: Array<{ key: PlatformFilter; label: string }> = [
  { key: 'all', label: 'iPhone + Android' },
  { key: 'ios', label: 'iPhone' },
  { key: 'android', label: 'Android' },
];
export const PLATFORM_LABEL: Record<'ios' | 'android', string> = { ios: 'iPhone', android: 'Android' };

/** How many customers use each app (a customer with both counts in both). */
export function platformCounts(list: Array<Pick<AppCustomer, 'phones'>>): Record<'ios' | 'android', number> {
  const out = { ios: 0, android: 0 };
  for (const c of list) for (const p of platformsOf(c)) out[p] += 1;
  return out;
}

/**
 * The customer as seen through one app: only the phones of that app, and the notification permission those phones give (allowed if
 * any of them is, else said No if any did, else not turned on: the server's rule). Null when the customer does not use that app.
 */
export function forPlatform(c: AppCustomer, platform: PlatformFilter): AppCustomer | null {
  if (platform === 'all') return c;
  const phones = c.phones.filter((p) => phonePlatform(p) === platform);
  if (!phones.length) return null;
  const permission: AppPermission = phones.some((p) => p.permission === 'allowed') ? 'allowed' : phones.some((p) => p.permission === 'denied') ? 'denied' : 'notAsked';
  return { ...c, phones, permission };
}

/** The tiles at the top for the chosen app (the same counting as the server's, which only gives the all-apps numbers). */
export function countsFor(list: AppCustomer[], platform: PlatformFilter): AppCounts {
  const mine = list.map((c) => forPlatform(c, platform)).filter((c): c is AppCustomer => c !== null);
  const allowed = mine.filter((c) => c.permission === 'allowed');
  return {
    customers: mine.length,
    allowed: allowed.length,
    denied: mine.filter((c) => c.permission === 'denied').length,
    notAsked: mine.filter((c) => c.permission === 'notAsked').length,
    phones: mine.reduce((n, c) => n + c.phones.length, 0),
    orders: allowed.filter((c) => c.orders).length,
    menu: allowed.filter((c) => c.menuSwitch).length,
    reminders: allowed.filter((c) => c.reminders).length,
    allOff: allowed.filter((c) => !c.orders && !c.menuSwitch && !c.reminders).length,
  };
}

/** How many customers use only the iPhone app, only the Android app, and both (so the iPhone + Android numbers add up). */
export function platformSplit(list: Array<Pick<AppCustomer, 'phones'>>): { iosOnly: number; androidOnly: number; both: number } {
  const out = { iosOnly: 0, androidOnly: 0, both: 0 };
  for (const c of list) {
    const ps = platformsOf(c);
    if (ps.length === 2) out.both += 1;
    else if (ps[0] === 'android') out.androidOnly += 1;
    else if (ps[0] === 'ios') out.iosOnly += 1;
  }
  return out;
}

/** "84 iPhone · 1 Android · 1 both": the three add up to everyone using the app. */
export function splitText(split: { iosOnly: number; androidOnly: number; both: number }): string {
  return [`${split.iosOnly} iPhone`, `${split.androidOnly} Android`, ...(split.both ? [`${split.both} both`] : [])].join(' · ');
}

/** Will a menu alert reach this customer? Only the app's own menu switch decides (the menu alerts email list is not needed). */
export const getsMenuAlerts = (c: AppCustomer): boolean => c.menuSwitch;

/** What to show for the menu alerts: On, or Off (switched off in the app). */
export function menuStatus(c: AppCustomer): { label: 'On' | 'Off'; on: boolean } {
  return c.menuSwitch ? { label: 'On', on: true } : { label: 'Off', on: false };
}

const digits = (text: string) => text.replace(/\D/g, '');

/** Keeps the customers matching the search (name, email, phone number, phone model) and the chosen filter. */
export function filterAppCustomers(list: AppCustomer[], search: string, filter: AppFilter, platform: PlatformFilter = 'all'): AppCustomer[] {
  const q = search.trim().toLowerCase();
  const qDigits = digits(q);
  // with one app chosen, each customer is seen through that app's phones only (its permission included)
  const seen = platform === 'all' ? list : list.map((c) => forPlatform(c, platform)).filter((c): c is AppCustomer => c !== null);
  return seen.filter((c) => {
    // the switch filters only mean something for customers who allowed notifications on the phone
    if (filter === 'allowed' && c.permission !== 'allowed') return false;
    if (filter === 'denied' && c.permission !== 'denied') return false;
    if (filter === 'notAsked' && c.permission !== 'notAsked') return false;
    if (filter === 'ordersOff' && (c.permission !== 'allowed' || c.orders)) return false;
    if (filter === 'menuOff' && (c.permission !== 'allowed' || getsMenuAlerts(c))) return false;
    if (filter === 'remindersOn' && (c.permission !== 'allowed' || !c.reminders)) return false;
    if (filter === 'allOff' && (c.permission !== 'allowed' || c.orders || getsMenuAlerts(c) || c.reminders)) return false;
    if (!q) return true;
    if (c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)) return true;
    if (qDigits.length >= 3 && digits(c.phone).includes(qDigits)) return true;
    return c.phones.some((p) => p.deviceName.toLowerCase().includes(q));
  });
}

export const PERMISSION_LABEL: Record<AppPermission, string> = { allowed: 'Notifications allowed', denied: 'Said No', notAsked: 'Not turned on' };

/** "iPhone of Amy · app 1.0.1", or "iPhone" when the phone sent no name; a phone that is not allowed says so. */
export function phoneText(p: AppPhone): string {
  // Android phones name themselves by model ("Pixel 7"), so the app type is added to be clear
  const base = p.deviceName ? (p.platform === 'android' && !/android/i.test(p.deviceName) ? `${p.deviceName} (Android)` : p.deviceName) : p.platform === 'android' ? 'Android phone' : p.platform === 'ios' ? 'iPhone' : p.platform || 'Phone';
  const named = p.appVersion ? `${base} · app ${p.appVersion}` : base;
  return p.permission === 'allowed' || !p.permission ? named : `${named} (${PERMISSION_LABEL[p.permission].toLowerCase()})`;
}

/** "Oct 21, 5:32 PM" in Pacific time, or a dash when we never heard from the phone. */
export function seenText(iso: string | null): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });
}
