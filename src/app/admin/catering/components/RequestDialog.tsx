'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { IconListCheck, IconMail, IconPhone, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import {
  CATERING_STATUSES,
  CATERING_STATUS_LABEL,
  LIMITS,
  formatMoney,
  formatPhone,
  isDay,
  lineTotal,
  parseMoney,
  pickedItems,
  type CateringAnswer,
  type CateringStatus,
} from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import { CATERING_API, DARK, StatusChip } from './shared';


/** an item line while it is being typed (numbers stay text until saved) */
interface ItemDraft {
  key: number;
  name: string;
  quantity: string;
  unit: string;
  price: string;
  note: string;
}

let keySeq = 1;
const toDraft = (i: { name: string; quantity: number; unit: string; price: number | null; note: string }): ItemDraft => ({
  key: keySeq++,
  name: i.name,
  quantity: String(i.quantity),
  unit: i.unit,
  price: i.price === null ? '' : String(i.price),
  note: i.note,
});
const emptyDraft = (name = ''): ItemDraft => ({ key: keySeq++, name, quantity: '1', unit: '', price: '', note: '' });

const dayToDate = (day: string) => (isDay(day) ? new Date(`${day}T12:00:00`) : null);
const dateToDay = (d: Date | null) =>
  d && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
        <Typography sx={{ fontWeight: 800, fontSize: 15 }}>{title}</Typography>
        {action}
      </Box>
      {children}
    </Paper>
  );
}

/**
 * One catering request: the customer's answers (editable), the status, the final agreed items (free text, with price) and the
 * team's notes. One Save button sends every change at once.
 */
export default function RequestDialog({
  request,
  token,
  onClose,
  onSaved,
  onDeleted,
  onToast,
}: {
  request: CateringRequestView;
  token: string | null;
  onClose: () => void;
  onSaved: (r: CateringRequestView) => void;
  onDeleted: (id: string) => void;
  onToast: (text: string) => void;
}) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [status, setStatus] = useState<CateringStatus>(request.status);
  const [contact, setContact] = useState({ name: request.contact.name, phone: formatPhone(request.contact.phone), email: request.contact.email });
  const [answers, setAnswers] = useState<Record<string, string | string[]>>(() => Object.fromEntries(request.answers.map((a) => [a.questionId, a.value])));
  const [items, setItems] = useState<ItemDraft[]>(() => request.items.map(toDraft));
  const [notes, setNotes] = useState(request.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const snapshot = useMemo(
    () => JSON.stringify({ status: request.status, contact: { name: request.contact.name, phone: formatPhone(request.contact.phone), email: request.contact.email }, answers: Object.fromEntries(request.answers.map((a) => [a.questionId, a.value])), items: request.items.map(({ name, quantity, unit, price, note }) => ({ name, quantity: String(quantity), unit, price: price === null ? '' : String(price), note })), notes: request.notes }),
    [request]
  );
  const current = JSON.stringify({ status, contact, answers, items: items.map(({ name, quantity, unit, price, note }) => ({ name, quantity, unit, price, note })), notes });
  const dirty = current !== snapshot;

  const total = useMemo(() => {
    let cents = 0;
    let unpriced = 0;
    for (const i of items) {
      if (!i.name.trim()) continue;
      const price = parseMoney(i.price);
      const qty = Number(i.quantity || 1);
      if (price === null || price === undefined || !Number.isFinite(qty)) unpriced += 1;
      else cents += Math.round((lineTotal({ quantity: qty, price }) ?? 0) * 100);
    }
    return { total: cents / 100, unpriced };
  }, [items]);

  const picks = pickedItems(request.answers.map((a) => ({ ...a, value: answers[a.questionId] ?? a.value })));
  const missingPicks = picks.filter((p) => !items.some((i) => i.name.trim().toLowerCase() === p.item.toLowerCase()));

  const setItem = (key: number, patch: Partial<ItemDraft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${CATERING_API}/requests/${request.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, contact, answers, items: items.filter((i) => i.name.trim()), notes }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      onSaved(json.data);
      setItems(json.data.items.map(toDraft));
      setContact({ name: json.data.contact.name, phone: formatPhone(json.data.contact.phone), email: json.data.contact.email });
      onToast('Saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${CATERING_API}/requests/${request.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete');
      onDeleted(request.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
      setConfirmDelete(false);
    }
  };

  const tryClose = () => (dirty ? setConfirmClose(true) : onClose());

  const answerField = (a: CateringAnswer) => {
    const v = answers[a.questionId];
    if (a.type === 'choice') {
      const picked = Array.isArray(v) ? v : [];
      return (
        <Box key={a.questionId}>
          <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>
            {a.label} {picked.length > 0 && <Box component="span" sx={{ color: '#6B7280', fontWeight: 500 }}>· {picked.length} picked</Box>}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
            {(a.options ?? []).map((o) => {
              const on = picked.includes(o);
              return (
                <Chip
                  key={o}
                  label={o}
                  size="small"
                  onClick={() => setAnswers((x) => ({ ...x, [a.questionId]: on ? picked.filter((p) => p !== o) : [...picked, o] }))}
                  variant={on ? 'filled' : 'outlined'}
                  sx={{ height: 'auto', py: 0.5, '& .MuiChip-label': { whiteSpace: 'normal' }, ...(on ? { bgcolor: '#1F1712', color: '#fff', fontWeight: 600 } : { color: '#6B7280' }) }}
                />
              );
            })}
          </Box>
        </Box>
      );
    }
    if (a.type === 'date') {
      return (
        <DatePicker
          key={a.questionId}
          label={a.label}
          value={dayToDate(typeof v === 'string' ? v : '')}
          onChange={(d) => setAnswers((x) => ({ ...x, [a.questionId]: dateToDay(d as Date | null) }))}
          format="EEE, MMM d, yyyy"
          slotProps={{ textField: { fullWidth: true, size: 'small' }, field: { clearable: true } }}
        />
      );
    }
    return (
      <TextField
        key={a.questionId}
        label={a.label}
        size="small"
        fullWidth
        multiline={a.type === 'paragraph'}
        minRows={a.type === 'paragraph' ? 2 : undefined}
        value={typeof v === 'string' ? v : ''}
        onChange={(e) => setAnswers((x) => ({ ...x, [a.questionId]: e.target.value }))}
        inputProps={{ maxLength: a.type === 'paragraph' ? LIMITS.paragraph : LIMITS.text }}
      />
    );
  };

  const textAnswers = request.answers.filter((a) => a.type !== 'choice');
  const choiceAnswers = request.answers.filter((a) => a.type === 'choice');

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Dialog open onClose={tryClose} fullScreen={phone} fullWidth maxWidth="md">
        <DialogTitle sx={{ pr: 6, pb: 1 }}>
          <Typography component="span" sx={{ display: 'block', fontWeight: 800, fontSize: 19, overflowWrap: 'anywhere' }}>{request.contact.name || 'Catering request'}</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
            <Typography component="span" sx={{ fontSize: 13, color: '#6B7280' }}>{request.requestNo}</Typography>
            <StatusChip status={request.status} />
            {request.teamEmail?.error && (
              <Tooltip title={request.teamEmail.error}><Chip size="small" color="warning" label="Team email failed" /></Tooltip>
            )}
          </Box>
          <IconButton aria-label="Close" onClick={tryClose} sx={{ position: 'absolute', right: 8, top: 8 }}><IconX size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2, bgcolor: '#FAFAF9', p: { xs: 1.5, sm: 2.5 } }}>
          <Section title="Status">
            <TextField select size="small" value={status} onChange={(e) => setStatus(e.target.value as CateringStatus)} sx={{ minWidth: 200 }}>
              {CATERING_STATUSES.map((s) => <MenuItem key={s} value={s}>{CATERING_STATUS_LABEL[s]}</MenuItem>)}
            </TextField>
          </Section>

          <Section
            title="Contact"
            action={
              <Box sx={{ display: 'flex', gap: 0.5 }}>
                {request.contact.phone && <Button size="small" startIcon={<IconPhone size={15} />} href={`tel:+1${request.contact.phone}`}>Call</Button>}
                {request.contact.email && <Button size="small" startIcon={<IconMail size={15} />} href={`mailto:${request.contact.email}`}>Email</Button>}
              </Box>
            }
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' }, gap: 1.5 }}>
              <TextField size="small" label="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
              <TextField size="small" label="Phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} type="tel" />
              <TextField size="small" label="Email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} type="email" />
            </Box>
          </Section>

          {textAnswers.length > 0 && (
            <Section title="Event">
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>{textAnswers.map(answerField)}</Box>
            </Section>
          )}

          {choiceAnswers.length > 0 && (
            <Section title="Menu picks (tap to change)">
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{choiceAnswers.map(answerField)}</Box>
            </Section>
          )}

          <Section
            title="Agreed items (catering order)"
            action={
              <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                <Tooltip title={missingPicks.length ? 'Adds each menu pick that is not in the list yet' : 'Every pick is already in the list'}>
                  <span>
                    <Button size="small" startIcon={<IconListCheck size={15} />} disabled={missingPicks.length === 0} onClick={() => setItems((list) => [...list.filter((i) => i.name.trim()), ...missingPicks.map((p) => emptyDraft(p.item))])}>
                      Add picks{missingPicks.length ? ` (${missingPicks.length})` : ''}
                    </Button>
                  </span>
                </Tooltip>
                <Button size="small" startIcon={<IconPlus size={15} />} onClick={() => setItems((list) => [...list, emptyDraft()])}>Add item</Button>
              </Box>
            }
          >
            {items.length === 0 ? (
              <Typography sx={{ fontSize: 14, color: '#6B7280' }}>No items yet. Add what was agreed with the customer, with quantities and prices.</Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {items.map((i, index) => {
                  const price = parseMoney(i.price);
                  const qty = Number(i.quantity || 1);
                  const lt = price !== null && price !== undefined && Number.isFinite(qty) ? lineTotal({ quantity: qty, price }) : null;
                  return (
                    <Box key={i.key} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr 1fr auto', sm: 'minmax(0,3fr) 80px 100px 110px 90px auto' }, gap: 1, alignItems: 'center', pb: 1, borderBottom: index < items.length - 1 ? '1px dashed #E5E7EB' : 'none' }}>
                      <TextField size="small" label="Item" value={i.name} onChange={(e) => setItem(i.key, { name: e.target.value })} inputProps={{ maxLength: LIMITS.itemName }} sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }} />
                      <TextField size="small" label="Qty" value={i.quantity} onChange={(e) => setItem(i.key, { quantity: e.target.value })} inputProps={{ inputMode: 'decimal' }} error={!Number.isFinite(qty) || qty <= 0} />
                      <TextField size="small" label="Unit" placeholder="tray" value={i.unit} onChange={(e) => setItem(i.key, { unit: e.target.value })} inputProps={{ maxLength: LIMITS.unit }} />
                      <TextField size="small" label="Price each" value={i.price} onChange={(e) => setItem(i.key, { price: e.target.value })} error={price === undefined} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} inputProps={{ inputMode: 'decimal' }} sx={{ gridColumn: { xs: '1 / 3', sm: 'auto' } }} />
                      <Typography sx={{ fontWeight: 700, fontSize: 14, textAlign: 'right', gridColumn: { xs: '3 / 4', sm: 'auto' } }}>{lt === null ? '–' : formatMoney(lt)}</Typography>
                      <IconButton aria-label={`Remove ${i.name || 'item'}`} size="small" onClick={() => setItems((list) => list.filter((x) => x.key !== i.key))} sx={{ gridRow: { xs: 2, sm: 'auto' }, gridColumn: { xs: 4, sm: 'auto' } }}>
                        <IconTrash size={17} />
                      </IconButton>
                      <TextField size="small" placeholder="Note (optional)" value={i.note} onChange={(e) => setItem(i.key, { note: e.target.value })} inputProps={{ maxLength: LIMITS.itemNote }} sx={{ gridColumn: '1 / -1' }} />
                    </Box>
                  );
                })}
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: 1, pt: 0.5 }}>
                  <Typography sx={{ color: '#6B7280', fontSize: 14 }}>Total</Typography>
                  <Typography sx={{ fontWeight: 800, fontSize: 18 }}>{formatMoney(total.total)}</Typography>
                </Box>
                {total.unpriced > 0 && <Typography sx={{ textAlign: 'right', fontSize: 12.5, color: '#92400E' }}>{total.unpriced} item{total.unpriced === 1 ? '' : 's'} not priced yet</Typography>}
              </Box>
            )}
          </Section>

          <Section title="Team notes">
            <TextField fullWidth multiline minRows={2} size="small" placeholder="Only the team sees this" value={notes} onChange={(e) => setNotes(e.target.value)} inputProps={{ maxLength: LIMITS.notes }} />
          </Section>

          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 1.5, sm: 3 }, py: 1.5, gap: 1, justifyContent: 'space-between' }}>
          <Button color="error" startIcon={<IconTrash size={16} />} onClick={() => setConfirmDelete(true)}>Delete</Button>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button onClick={tryClose}>Close</Button>
            <Button variant="contained" onClick={save} disabled={!dirty || saving} sx={DARK}>{saving ? 'Saving…' : 'Save'}</Button>
          </Box>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this request?</DialogTitle>
        <DialogContent><Typography>{request.requestNo} from {request.contact.name || 'this customer'} is removed for good. Use the status Cancelled to keep it.</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
          <Button color="error" variant="contained" onClick={remove}>Delete</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmClose} onClose={() => setConfirmClose(false)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Close without saving?</DialogTitle>
        <DialogContent><Typography>Your changes to this request will be lost.</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmClose(false)}>Keep editing</Button>
          <Button color="error" onClick={onClose}>Discard</Button>
        </DialogActions>
      </Dialog>
    </LocalizationProvider>
  );
}

