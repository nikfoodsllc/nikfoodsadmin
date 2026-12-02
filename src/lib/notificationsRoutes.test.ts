import { describe, it, expect } from 'vitest';
import { notificationsTarget } from './notificationsRoutes';

describe('notificationsTarget', () => {
  it('maps the page routes', () => {
    expect(notificationsTarget(['summary'], 'GET')).toBe('/api/admin/push/summary');
    expect(notificationsTarget(['app-users'], 'GET')).toBe('/api/admin/push/app-users');
    expect(notificationsTarget(['app-activity'], 'GET')).toBe('/api/admin/push/app-activity');
    expect(notificationsTarget(['app-activity'], 'POST')).toBeNull();
    expect(notificationsTarget(['templates'], 'GET')).toBe('/api/admin/push/templates');
    expect(notificationsTarget(['templates'], 'POST')).toBe('/api/admin/push/templates');
    expect(notificationsTarget(['send-menu'], 'POST')).toBe('/api/admin/push/send-menu');
    expect(notificationsTarget(['test'], 'POST')).toBe('/api/admin/push/test');
    expect(notificationsTarget(['app-update'], 'GET')).toBe('/api/admin/push/app-update');
    expect(notificationsTarget(['app-update'], 'PUT')).toBe('/api/admin/push/app-update');
    expect(notificationsTarget(['app-update'], 'POST')).toBe('/api/admin/push/app-update');
  });
  it('maps one saved text by its id', () => {
    expect(notificationsTarget(['templates', '65f1a2b3c4d5e6f7a8b9c0d1'], 'PUT')).toBe('/api/admin/push/templates/65f1a2b3c4d5e6f7a8b9c0d1');
    expect(notificationsTarget(['templates', '65f1a2b3c4d5e6f7a8b9c0d1'], 'DELETE')).toBe('/api/admin/push/templates/65f1a2b3c4d5e6f7a8b9c0d1');
  });
  it('maps scheduled notifications', () => {
    expect(notificationsTarget(['scheduled'], 'GET')).toBe('/api/admin/push/scheduled');
    expect(notificationsTarget(['scheduled'], 'POST')).toBe('/api/admin/push/scheduled');
    expect(notificationsTarget(['scheduled', '65f1a2b3c4d5e6f7a8b9c0d1'], 'DELETE')).toBe('/api/admin/push/scheduled/65f1a2b3c4d5e6f7a8b9c0d1');
    expect(notificationsTarget(['scheduled'], 'DELETE')).toBeNull();
    expect(notificationsTarget(['scheduled', '65f1a2b3c4d5e6f7a8b9c0d1'], 'PUT')).toBeNull();
    expect(notificationsTarget(['scheduled', '../x'], 'DELETE')).toBeNull();
  });
  it('refuses wrong methods, odd ids and unknown paths', () => {
    expect(notificationsTarget(['summary'], 'POST')).toBeNull();
    expect(notificationsTarget(['app-users'], 'POST')).toBeNull();
    expect(notificationsTarget(['app-users'], 'DELETE')).toBeNull();
    expect(notificationsTarget(['send-menu'], 'GET')).toBeNull();
    expect(notificationsTarget(['app-update'], 'DELETE')).toBeNull();
    expect(notificationsTarget(['app-update', 'x'], 'GET')).toBeNull();
    expect(notificationsTarget(['templates', '../admin'], 'PUT')).toBeNull();
    expect(notificationsTarget(['templates', 'x'], 'DELETE')).toBeNull();
    expect(notificationsTarget(['anything'], 'GET')).toBeNull();
    expect(notificationsTarget(['templates', 'a', 'b'], 'PUT')).toBeNull();
  });
});
