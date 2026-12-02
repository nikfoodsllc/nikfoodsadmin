'use client';

import { Box, Typography } from '@mui/material';
import { comboSlotLabel, isComboSlot, type ComboSlot } from '@/utils/comboSlots';

const COLORS: Record<ComboSlot, { color: string; bg: string }> = {
  veg_curry: { color: '#B45309', bg: '#FEF3C7' },
  vegetable: { color: '#047857', bg: '#D1FAE5' },
  nonveg: { color: '#B91C1C', bg: '#FEE2E2' },
  none: { color: '#4B5563', bg: '#F3F4F6' },
};

/** Which part of a day's combo the dish fills (Veg curry / Vegetable / Non-veg dish / Not in combos), or "Not set". */
export default function ComboSlotBadge({ value, combo }: { value?: string | null; combo?: boolean }) {
  if (combo || !isComboSlot(value)) {
    return (
      <Typography sx={{ fontSize: '12.5px', fontStyle: 'italic', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
        {combo ? 'Combo' : comboSlotLabel(value)}
      </Typography>
    );
  }
  const c = COLORS[value];
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.5, borderRadius: 1.5, backgroundColor: c.bg, whiteSpace: 'nowrap' }}>
      <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: c.color }} />
      <Typography variant="caption" sx={{ fontSize: '12px', fontWeight: 600, color: c.color }}>
        {comboSlotLabel(value)}
      </Typography>
    </Box>
  );
}
