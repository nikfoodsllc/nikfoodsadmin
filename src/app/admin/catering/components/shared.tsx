'use client';

export const CATERING_API = '/api/admin/catering';

/** the customer page on the site this admin belongs to */
export function customerPageUrl(): string {
  if (typeof window !== 'undefined' && /nikfoodsadmin-dev|localhost/.test(window.location.hostname)) return 'https://livesite-dev.vercel.app/catering';
  return 'https://www.nikfoods.com/catering';
}

export const DARK = { bgcolor: '#1F1712', '&:hover': { bgcolor: '#3A2A1E' } };
