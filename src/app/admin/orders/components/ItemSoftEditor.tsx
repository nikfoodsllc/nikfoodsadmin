'use client';

import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, InputLabel, MenuItem, Select, Typography } from '@mui/material';
import { IconPencil } from '@tabler/icons-react';
import { changeText, editableParts, swapChoices, type EditLine } from '@/utils/orderItemEdit';
import { comboSpiceKey, getOptionSpice, getSectionSpice, optionSpiceKey, optionSpiceLevels } from '@/utils/comboSpice';
import { formatPSTDateTime } from '@/utils/timezone';

interface Props {
  orderId: string;
  token: string | null;
  line: number;
  item: number;
  data: EditLine;
  /** the order is not delivered or cancelled */
  canEdit: boolean;
  onChanged: () => Promise<void> | void;
}

const optionLabel = (o: { item?: { name?: string } | null; portion?: string } | undefined) => (o ? `${o.item?.name ?? 'Item'}${o.portion ? ` (${o.portion})` : ''}` : '');

/** "Change spice / choices" on an order item (soft changes that do not change the price), and the record of earlier changes. */
export default function ItemSoftEditor({ orderId, token, line, item, data, canEdit, onChanged }: Props) {
  const parts = editableParts(data);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [spice, setSpice] = useState('');
  const [picks, setPicks] = useState<Record<string, string[]>>({});
  const [optSpice, setOptSpice] = useState<Record<string, string>>({});
  const [secSpice, setSecSpice] = useState<Record<string, string>>({});

  const history = data.softEdits ?? [];
  const isCombo = parts.sections.length > 0;

  const start = () => {
    const sel = data.comboSelections ?? {};
    setSpice(data.spiceLevel ?? '');
    setPicks(Object.fromEntries(parts.sections.map(({ section, picks: p }) => [section._id, [...p]])));
    const os: Record<string, string> = {};
    for (const { section, picks: p } of parts.sections) for (const id of p) os[`${section._id}:${id}`] = getOptionSpice(sel, section._id, id) ?? '';
    setOptSpice(os);
    setSecSpice(Object.fromEntries(parts.sectionSpice.map(({ section }) => [section._id, getSectionSpice(sel, section._id) ?? ''])));
    setError('');
    setOpen(true);
  };

  const swap = (sectionId: string, index: number, id: string) => {
    const list = [...(picks[sectionId] ?? [])];
    const old = list[index];
    list[index] = id;
    setPicks({ ...picks, [sectionId]: list });
    // the new pick starts with the level the old one had
    setOptSpice((s) => ({ ...s, [`${sectionId}:${id}`]: s[`${sectionId}:${id}`] || s[`${sectionId}:${old}`] || '' }));
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = { line, item };
      if (parts.spiceLevels.length) body.spiceLevel = spice;
      if (isCombo) {
        const sel: Record<string, string[]> = { ...(data.comboSelections ?? {}) };
        for (const key of Object.keys(sel)) if (key.startsWith('spice:')) delete sel[key];
        for (const [sectionId, ids] of Object.entries(picks)) sel[sectionId] = ids;
        if (parts.perItem) {
          for (const [sectionId, ids] of Object.entries(picks)) for (const id of ids) if (optSpice[`${sectionId}:${id}`]) sel[optionSpiceKey(sectionId, id)] = [optSpice[`${sectionId}:${id}`]];
        } else {
          // keep the section-level picks of the old style
          for (const [key, value] of Object.entries(data.comboSelections ?? {})) if (key.startsWith('spice:')) sel[key] = value;
          for (const [sectionId, level] of Object.entries(secSpice)) {
            if (level) sel[comboSpiceKey(sectionId)] = [level];
            else delete sel[comboSpiceKey(sectionId)];
          }
        }
        body.comboSelections = sel;
      }
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/item-edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || json.success === false) throw new Error(json.error || 'Something went wrong. Please try again.');
      await onChanged();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!parts.any && history.length === 0) return null;

  return (
    <Box sx={{ ml: 1.75, mt: 0.5 }}>
      {history.map((edit, i) => (
        <Typography key={i} variant="caption" sx={{ display: 'block', color: '#7C3AED', fontWeight: 500 }}>
          Changed{edit.by?.name ? ` by ${edit.by.name}` : ''} {formatPSTDateTime(edit.at)}: {edit.changes.map(changeText).join('; ')}
        </Typography>
      ))}
      {canEdit && parts.any && token && (
        <Button size="small" startIcon={<IconPencil size={14} />} onClick={start} sx={{ p: 0, minWidth: 0, fontSize: 12, textTransform: 'none', color: '#7C3AED' }}>
          {isCombo ? 'Change spice / choices' : 'Change spice'}
        </Button>
      )}

      <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ pb: 1 }}>{data.food.name ?? 'Item'}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: '#6B7280', mb: 2 }}>
            Changes that keep the price. The kitchen reports and the customer&apos;s order page show the new choice. No email is sent.
          </Typography>
          {parts.spiceLevels.length > 0 && (
            <FormControl fullWidth size="small" sx={{ mb: 2 }}>
              <InputLabel id="soft-spice">Spice level</InputLabel>
              <Select labelId="soft-spice" label="Spice level" value={spice} onChange={(e) => setSpice(String(e.target.value))}>
                {parts.spiceLevels.map((l) => (
                  <MenuItem key={l} value={l}>{l}</MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          {parts.sections.map(({ section, picks: original }) => (
            <Box key={section._id} sx={{ mb: 2 }}>
              <Typography variant="caption" sx={{ fontWeight: 600, color: '#374151', display: 'block', mb: 1 }}>{section.title}</Typography>
              {original.map((originalId, index) => {
                const current = picks[section._id]?.[index] ?? originalId;
                const choices = swapChoices(section, originalId);
                const option = section.selectedItems.find((o) => o._id === current);
                const levels = parts.perItem ? optionSpiceLevels(data.food, option) : [];
                return (
                  <Box key={index} sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
                    <FormControl size="small" sx={{ flex: '1 1 160px', minWidth: 0 }}>
                      <Select value={current} disabled={choices.length < 2} onChange={(e) => swap(section._id, index, String(e.target.value))} inputProps={{ 'aria-label': `${section.title} pick ${index + 1}` }}>
                        {choices.map((o) => (
                          <MenuItem key={o._id} value={o._id}>{optionLabel(o)}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    {levels.length > 0 && (
                      <FormControl size="small" sx={{ flex: '1 1 130px', minWidth: 0 }}>
                        <Select displayEmpty value={optSpice[`${section._id}:${current}`] ?? ''} onChange={(e) => setOptSpice((s) => ({ ...s, [`${section._id}:${current}`]: String(e.target.value) }))} inputProps={{ 'aria-label': `${optionLabel(option)} spice` }}>
                          <MenuItem value="" disabled>Spice level</MenuItem>
                          {levels.map((l) => (
                            <MenuItem key={l} value={l}>{l}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                  </Box>
                );
              })}
              {parts.sectionSpice.some((s) => s.section._id === section._id) && (
                <FormControl fullWidth size="small">
                  <Select displayEmpty value={secSpice[section._id] ?? ''} onChange={(e) => setSecSpice((s) => ({ ...s, [section._id]: String(e.target.value) }))} inputProps={{ 'aria-label': `${section.title} spice` }}>
                    <MenuItem value="">Same as the combo</MenuItem>
                    {parts.sectionSpice.find((s) => s.section._id === section._id)!.levels.map((l) => (
                      <MenuItem key={l} value={l}>{l}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
            </Box>
          ))}
          {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={busy} startIcon={busy ? <CircularProgress size={14} color="inherit" /> : undefined}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
