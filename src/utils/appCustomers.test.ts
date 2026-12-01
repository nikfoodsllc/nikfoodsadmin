import { describe, it, expect } from 'vitest';
import { countsFor, filterAppCustomers, forPlatform, getsMenuAlerts, menuStatus, phoneText, platformSplit, seenText, splitText, type AppCustomer, platformCounts, platformsOf } from './appCustomers';

const c = (over: Partial<AppCustomer>): AppCustomer => ({ permission: 'allowed', userId: 'x', name: 'Amy Rao', email: 'amy@example.com', phone: '2065550101', phones: [{ permission: 'allowed', platform: 'ios', deviceName: "Amy's iPhone", appVersion: '1.0.1', lastSeenAt: null, firstSeenAt: null }], lastSeenAt: null, orders: true, menuSwitch: true, menuSubscribed: true, reminders: false, ...over });

describe('menu alerts wording', () => {
  it('only needs the app switch (not the email list)', () => {
    expect(menuStatus(c({}))).toEqual({ label: 'On', on: true });
    expect(menuStatus(c({ menuSwitch: false }))).toEqual({ label: 'Off', on: false });
    expect(menuStatus(c({ menuSubscribed: false }))).toEqual({ label: 'On', on: true });
    expect(getsMenuAlerts(c({ menuSubscribed: false }))).toBe(true);
    expect(getsMenuAlerts(c({ menuSwitch: false, menuSubscribed: true }))).toBe(false);
  });
});

describe('filterAppCustomers', () => {
  const list = [c({ userId: 'a' }), c({ userId: 'b', name: 'Bob', email: 'bob@example.com', phone: '4255550202', orders: false, phones: [{ permission: 'allowed', platform: 'ios', deviceName: 'Work phone', appVersion: '', lastSeenAt: null, firstSeenAt: null }] }), c({ userId: 'd', name: 'Dev', email: 'd@example.com', orders: false, menuSwitch: false, reminders: false }), c({ userId: 'e', name: 'Eve', email: 'e@example.com', reminders: true })];
  const ids = (l: AppCustomer[]) => l.map((x) => x.userId);
  it('filters by switch', () => {
    expect(ids(filterAppCustomers(list, '', 'all'))).toEqual(['a', 'b', 'd', 'e']);
    expect(ids(filterAppCustomers(list, '', 'ordersOff'))).toEqual(['b', 'd']);
    expect(ids(filterAppCustomers(list, '', 'menuOff'))).toEqual(['d']);
    expect(ids(filterAppCustomers(list, '', 'remindersOn'))).toEqual(['e']);
    expect(ids(filterAppCustomers(list, '', 'allOff'))).toEqual(['d']);
  });
  it('searches name, email, phone digits and the phone model', () => {
    expect(ids(filterAppCustomers(list, 'bob', 'all'))).toEqual(['b']);
    expect(ids(filterAppCustomers(list, 'D@EXAMPLE', 'all'))).toEqual(['d']);
    expect(ids(filterAppCustomers(list, '(425) 555-0202', 'all'))).toEqual(['b']);
    expect(ids(filterAppCustomers(list, '0202', 'all'))).toEqual(['b']);
    expect(ids(filterAppCustomers(list, 'work', 'all'))).toEqual(['b']);
    expect(ids(filterAppCustomers(list, 'zzz', 'all'))).toEqual([]);
  });
  it('combines search and filter', () => {
    expect(ids(filterAppCustomers(list, 'bob', 'menuOff'))).toEqual([]);
    expect(ids(filterAppCustomers(list, 'bob', 'ordersOff'))).toEqual(['b']);
  });
});

describe('permission', () => {
  const list = [c({ userId: 'a' }), c({ userId: 'n', permission: 'denied', orders: false }), c({ userId: 'u', permission: 'notAsked', reminders: true })];
  const ids = (l: AppCustomer[]) => l.map((x) => x.userId);
  it('filters by what the phone allows', () => {
    expect(ids(filterAppCustomers(list, '', 'allowed'))).toEqual(['a']);
    expect(ids(filterAppCustomers(list, '', 'denied'))).toEqual(['n']);
    expect(ids(filterAppCustomers(list, '', 'notAsked'))).toEqual(['u']);
  });
  it('switch filters only look at customers who allowed notifications', () => {
    expect(ids(filterAppCustomers(list, '', 'ordersOff'))).toEqual([]);
    expect(ids(filterAppCustomers(list, '', 'remindersOn'))).toEqual([]);
    expect(ids(filterAppCustomers(list, '', 'allOff'))).toEqual([]);
  });
  it('a phone that is not allowed says so', () => {
    expect(phoneText({ permission: 'denied', platform: 'ios', deviceName: 'Pat', appVersion: '1.0.2', lastSeenAt: null, firstSeenAt: null })).toBe('Pat · app 1.0.2 (said no)');
    expect(phoneText({ permission: 'notAsked', platform: 'ios', deviceName: '', appVersion: '', lastSeenAt: null, firstSeenAt: null })).toBe('iPhone (not turned on)');
  });
});

describe('text helpers', () => {
  it('phone and time text', () => {
    expect(phoneText({ permission: 'allowed', platform: 'ios', deviceName: "Amy's iPhone", appVersion: '1.0.1', lastSeenAt: null, firstSeenAt: null })).toBe("Amy's iPhone · app 1.0.1");
    expect(phoneText({ permission: 'allowed', platform: 'ios', deviceName: '', appVersion: '', lastSeenAt: null, firstSeenAt: null })).toBe('iPhone');
    expect(seenText(null)).toBe('–');
    expect(seenText('nonsense')).toBe('–');
    expect(seenText('2026-10-21T17:32:00.000Z')).toBe('Oct 21, 10:32 AM');
  });
});

describe('iPhone and Android', () => {
  const phone = (platform: string) => ({ permission: 'allowed' as const, platform, deviceName: '', appVersion: '1.0.8', lastSeenAt: null, firstSeenAt: null });
  const base = { userId: 'u', name: 'A', email: 'a@x.com', phone: '', lastSeenAt: null, permission: 'allowed' as const, orders: true, menuSwitch: true, menuSubscribed: false, reminders: false };
  const ios = { ...base, userId: 'i', phones: [phone('ios')] };
  const android = { ...base, userId: 'a', phones: [phone('android')] };
  const both = { ...base, userId: 'b', phones: [phone('android'), phone('')] };
  it('tells the apps apart (no platform = iPhone)', () => {
    expect(platformsOf(ios)).toEqual(['ios']);
    expect(platformsOf(android)).toEqual(['android']);
    expect(platformsOf(both)).toEqual(['ios', 'android']);
    expect(platformCounts([ios, android, both])).toEqual({ ios: 2, android: 2 });
  });
  it('filters by app', () => {
    expect(filterAppCustomers([ios, android, both], '', 'all', 'android').map((c) => c.userId)).toEqual(['a', 'b']);
    expect(filterAppCustomers([ios, android, both], '', 'all', 'ios').map((c) => c.userId)).toEqual(['i', 'b']);
    expect(filterAppCustomers([ios, android, both], '', 'all').length).toBe(3);
  });
  it('names Android phones by model and says Android', () => {
    expect(phoneText({ ...phone('android'), deviceName: 'Pixel 7' })).toContain('Pixel 7 (Android)');
    expect(phoneText({ ...phone('android'), deviceName: '' })).toContain('Android phone');
  });
});

describe('iPhone / Android split', () => {
  const ph = (platform: string, permission: 'allowed' | 'denied' | 'notAsked' = 'allowed') => ({ permission, platform, deviceName: '', appVersion: '1.0.8', lastSeenAt: null, firstSeenAt: null });
  const list = [
    c({ userId: 'i1', phones: [ph('ios')] }),
    c({ userId: 'i2', permission: 'denied', phones: [ph('ios', 'denied')], orders: false }),
    c({ userId: 'a1', phones: [ph('android')], reminders: true }),
    // allowed on the iPhone, said No on Android: allowed overall, but Said No when looking at Android only
    c({ userId: 'b1', phones: [ph('ios'), ph('android', 'denied')] }),
  ];
  it('splits customers so the three numbers add up', () => {
    const split = platformSplit(list);
    expect(split).toEqual({ iosOnly: 2, androidOnly: 1, both: 1 });
    expect(split.iosOnly + split.androidOnly + split.both).toBe(list.length);
    expect(splitText(split)).toBe('2 iPhone · 1 Android · 1 both');
    expect(splitText({ iosOnly: 3, androidOnly: 0, both: 0 })).toBe('3 iPhone · 0 Android');
  });
  it('sees a customer through one app only', () => {
    expect(forPlatform(list[3], 'android')?.permission).toBe('denied');
    expect(forPlatform(list[3], 'ios')?.permission).toBe('allowed');
    expect(forPlatform(list[2], 'ios')).toBeNull();
    expect(forPlatform(list[0], 'all')).toBe(list[0]);
  });
  it('counts the tiles per app', () => {
    expect(countsFor(list, 'all')).toMatchObject({ customers: 4, allowed: 3, denied: 1, notAsked: 0 });
    expect(countsFor(list, 'ios')).toMatchObject({ customers: 3, allowed: 2, denied: 1, phones: 3 });
    expect(countsFor(list, 'android')).toMatchObject({ customers: 2, allowed: 1, denied: 1, reminders: 1 });
  });
  it('filters the list per app with that app\'s permission', () => {
    const ids = (l: AppCustomer[]) => l.map((x) => x.userId);
    expect(ids(filterAppCustomers(list, '', 'denied', 'android'))).toEqual(['b1']);
    expect(ids(filterAppCustomers(list, '', 'denied', 'ios'))).toEqual(['i2']);
    expect(ids(filterAppCustomers(list, '', 'all', 'android'))).toEqual(['a1', 'b1']);
  });
});
