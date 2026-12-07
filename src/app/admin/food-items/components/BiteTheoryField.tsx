'use client';

import { isBiteTheory } from '@/utils/biteTheory';
import ToggleRow from './ToggleRow';

/** Bite Theory switch for the edit dialogs. Admin-only: reports list BT items together; customers never see it. */
export default function BiteTheoryField({ value, onChange, disabled }: { value?: boolean | null; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <ToggleRow label="Bite Theory (BT)" caption="Admin only. Groups Bite Theory items together in reports." checked={isBiteTheory(value)} onChange={onChange} disabled={disabled} />;
}
