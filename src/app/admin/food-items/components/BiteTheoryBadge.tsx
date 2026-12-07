'use client';

import { Box, Typography } from '@mui/material';
import { biteTheoryLabel, isBiteTheory } from '@/utils/biteTheory';

/** Whether an item is a Bite Theory item: Yes (purple) or No. */
export default function BiteTheoryBadge({ value }: { value?: boolean | null }) {
  const yes = isBiteTheory(value);
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, paddingX: 1.5, paddingY: 0.5, borderRadius: 1.5, backgroundColor: yes ? '#EDE9FE' : '#F3F4F6', whiteSpace: 'nowrap' }}>
      <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: yes ? '#7C3AED' : '#9CA3AF' }} />
      <Typography variant="caption" sx={{ fontSize: '12px', fontWeight: 600, color: yes ? '#5B21B6' : '#6B7280' }}>
        {biteTheoryLabel(value)}
      </Typography>
    </Box>
  );
}
