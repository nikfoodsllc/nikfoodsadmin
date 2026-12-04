'use client';

import { Chip } from '@mui/material';
import { CATERING_STATUS_LABEL, type CateringStatus } from '@/utils/catering';

export const CATERING_API = '/api/admin/catering';

/** the customer page on the site this admin belongs to */
export function customerPageUrl(): string {
  if (typeof window !== 'undefined' && /nikfoodsadmin-dev|localhost/.test(window.location.hostname)) return 'https://livesite-dev.vercel.app/catering';
  return 'https://www.nikfoods.com/catering';
}

export const DARK = { bgcolor: '#1F1712', '&:hover': { bgcolor: '#3A2A1E' } };

export const STATUS_COLOR: Record<CateringStatus, { bg: string; fg: string }> = {
  new: { bg: '#DBEAFE', fg: '#1E40AF' },
  contacted: { bg: '#E0E7FF', fg: '#3730A3' },
  quoted: { bg: '#FEF3C7', fg: '#92400E' },
  confirmed: { bg: '#DCFCE7', fg: '#166534' },
  completed: { bg: '#F3F4F6', fg: '#374151' },
  cancelled: { bg: '#FEE2E2', fg: '#991B1B' },
};

export function StatusChip({ status }: { status: CateringStatus }) {
  const c = STATUS_COLOR[status];
  return <Chip size="small" label={CATERING_STATUS_LABEL[status]} sx={{ bgcolor: c.bg, color: c.fg, fontWeight: 700, height: 24 }} />;
}

