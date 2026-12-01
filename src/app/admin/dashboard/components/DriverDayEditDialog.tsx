'use client';

import { useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material';
import { money2 } from './ui';
import { formatMinutes, shortDay } from '@/utils/businessDashboard';

export interface EditTarget {
  date: string;
  driver: string;
  paidMinutes: number;
  deliveries: number;
  total: number;
  hourlyRate: number;
  perDelivery: number;
  overridden?: { paidMinutes: number; deliveries: number; total: number; by?: string; at?: string; note?: string };
}

/** Dashboard > Drivers > a route's Edit: correct that driver's day (time, deliveries, pay). Pay left empty is worked out from the rates. */
export default function DriverDayEditDialog({ token, target, onClose, onSaved }: { token: string; target: EditTarget | null; onClose: () => void; onSaved: () => void }) {
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [deliveries, setDeliveries] = useState('');
  const [pay, setPay] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!target) return;
    setHours(String(Math.floor(target.paidMinutes / 60)));
    setMinutes(String(target.paidMinutes % 60));
    setDeliveries(String(target.deliveries));
    // a pay that differs from the rates was typed by someone: show it; otherwise leave it empty (worked out)
    const fromRates = Math.round(((target.paidMinutes / 60) * target.hourlyRate + target.deliveries * target.perDelivery) * 100) / 100;
    setPay(target.overridden && Math.abs(fromRates - target.total) > 0.004 ? String(target.total) : '');
    setNote(target.overridden?.note ?? '');
    setError('');
  }, [target]);

  if (!target) return null;
  const original = target.overridden ?? { paidMinutes: target.paidMinutes, deliveries: target.deliveries, total: target.total };
  const h = Number(hours || 0);
  const m = Number(minutes || 0);
  const d = Number(deliveries || 0);
  const totalMinutes = Math.round(h * 60 + m);
  const valid = Number.isFinite(totalMinutes) && totalMinutes >= 0 && totalMinutes <= 1440 && m >= 0 && m < 60 && Number.isInteger(d) && d >= 0 && (pay === '' || Number(pay) >= 0);
  const worked = Math.round(((totalMinutes / 60) * target.hourlyRate + d * target.perDelivery) * 100) / 100;

  const save = async (reset: boolean) => {
    setBusy(true);
    setError('');
    try {
      const sameTime = totalMinutes === original.paidMinutes;
      const sameDeliveries = d === original.deliveries;
      const body = reset
        ? { date: target.date, driver: target.driver }
        : {
            date: target.date,
            driver: target.driver,
            ...(sameTime ? {} : { paidMinutes: totalMinutes }),
            ...(sameDeliveries ? {} : { deliveries: d }),
            ...(pay !== '' ? { pay: Number(pay) } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          };
      const res = await fetch('/api/admin/business-dashboard/driver-override', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save');
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ pb: 0.5 }}>
        {target.driver} · {shortDay(target.date)}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
          From OptimoRoute: {formatMinutes(original.paidMinutes)} · {original.deliveries} deliveries · {money2(original.total)}
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>Time paid</Typography>
        <Box sx={{ display: 'flex', gap: 1, mt: 0.5, mb: 2 }}>
          <TextField size="small" type="number" label="Hours" value={hours} onChange={(e) => setHours(e.target.value)} inputProps={{ min: 0, max: 24, inputMode: 'numeric' }} sx={{ flex: 1 }} />
          <TextField size="small" type="number" label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} inputProps={{ min: 0, max: 59, step: 15, inputMode: 'numeric' }} sx={{ flex: 1 }} />
        </Box>
        <TextField size="small" fullWidth type="number" label="Deliveries" value={deliveries} onChange={(e) => setDeliveries(e.target.value)} inputProps={{ min: 0, inputMode: 'numeric' }} sx={{ mb: 2 }} />
        <TextField
          size="small"
          fullWidth
          type="number"
          label="Pay"
          value={pay}
          onChange={(e) => setPay(e.target.value)}
          placeholder={worked.toFixed(2)}
          helperText={pay === '' ? `Empty = ${money2(worked)} from the time and deliveries` : 'This amount is paid whatever the time and deliveries'}
          inputProps={{ min: 0, step: 0.01, inputMode: 'decimal' }}
          InputLabelProps={{ shrink: true }}
          sx={{ mb: 2 }}
        />
        <TextField size="small" fullWidth label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 200 }} />
        {target.overridden?.by && (
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.5 }}>
            Last edited by {target.overridden.by}
            {target.overridden.at ? `, ${new Date(target.overridden.at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        {target.overridden && (
          <Button onClick={() => save(true)} disabled={busy} sx={{ mr: 'auto', textTransform: 'none' }}>
            Reset to OptimoRoute
          </Button>
        )}
        <Button onClick={onClose} disabled={busy} sx={{ textTransform: 'none' }}>Cancel</Button>
        <Button variant="contained" onClick={() => save(false)} disabled={busy || !valid} sx={{ textTransform: 'none' }}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
