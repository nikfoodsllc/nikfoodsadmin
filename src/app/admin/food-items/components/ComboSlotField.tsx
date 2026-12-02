'use client';

import { FormControl, InputLabel, MenuItem, Select, Typography, Box } from '@mui/material';
import { COMBO_SLOTS, comboSlotLabel, isComboSlot, type ComboSlot } from '@/utils/comboSlots';

/**
 * Combo Slot in the edit dialogs: which part of a day's Veg / Non-Veg Combo the dish fills when the menu is imported.
 * Not set = the import leaves the dish out of the combos. Saved with the item (null = back to Not set).
 */
export default function ComboSlotField({ value, onChange, disabled }: { value?: unknown; onChange: (value: ComboSlot | null) => void; disabled?: boolean }) {
  const current = isComboSlot(value) ? value : '';
  return (
    <Box>
      <FormControl size="small" fullWidth disabled={disabled}>
        <InputLabel id="combo-slot-label">Combo Slot</InputLabel>
        <Select
          labelId="combo-slot-label"
          label="Combo Slot"
          value={current}
          onChange={(e) => onChange(isComboSlot(e.target.value) ? e.target.value : null)}
        >
          <MenuItem value="">
            <em>Not set</em>
          </MenuItem>
          {COMBO_SLOTS.map((slot) => (
            <MenuItem key={slot} value={slot}>
              {comboSlotLabel(slot)}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <Typography variant="caption" sx={{ display: 'block', color: '#6B7280', mt: 0.5 }}>
        Where Import menu puts it in the day&apos;s combo: Veg curry, Vegetable or Non-veg dish.
      </Typography>
    </Box>
  );
}
