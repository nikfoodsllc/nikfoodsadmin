import { ObjectId } from 'mongodb';
import { jwtHandler } from '@/lib/jwt';
import { db } from '@/lib/db';

/**
 * Deactivating an admin or packer ends their access at once: every admin API request re-checks the account
 * (a sign-in token alone lasts 90 days). Missing account = no access; isActive false = no access.
 */
export async function isStaffStillActive(userId: string): Promise<boolean> {
  if (!ObjectId.isValid(userId)) return false;
  const r = await db.readOne<Record<string, unknown>>('users', { _id: new ObjectId(userId) });
  if (!r.success) throw new Error(r.error || 'lookup failed');
  return Boolean(r.data) && (r.data as { isActive?: boolean }).isActive !== false;
}

/** The staff user id in a valid admin/packer token, or null (no token, bad token, customer token). */
export function staffIdFromAuthHeader(header: string | null): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  const v = jwtHandler.verifyToken(header.substring(7));
  const p = v.success ? v.payload : undefined;
  return p && (p.role === 'admin' || p.role === 'packer') && p.userId ? String(p.userId) : null;
}
