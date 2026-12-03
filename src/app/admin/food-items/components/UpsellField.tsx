'use client';

import { isUpsell } from '@/utils/upsell';
import ToggleRow from './ToggleRow';

/** Upsell switch for the edit dialogs. On suggests the item to customers just before checkout (website and app). */
export default function UpsellField({ value, onChange, disabled }: { value?: boolean | null; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <ToggleRow label="Upsell" caption="Suggested before checkout, if not already in the cart." checked={isUpsell(value)} onChange={onChange} disabled={disabled} />;
}
