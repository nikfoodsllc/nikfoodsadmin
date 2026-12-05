'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconArrowDown, IconArrowUp, IconPencil, IconPlus, IconSearch, IconTrash } from '@tabler/icons-react';
import { LIMITS, formatMoney, parseMoney, type CateringMenuItem, type MenuMark } from '@/utils/catering';
import { CATERING_API, DARK } from './shared';

interface Section {
  id: string;
  label: string;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Green / red square with a dot, like Food Items */
export function MarkDot({ mark }: { mark: MenuMark | null }) {
  if (!mark) return <Box sx={{ width: 14, height: 14, flexShrink: 0, border: '1.5px dashed #D1D5DB', borderRadius: '3px' }} title="Not marked" />;
  const color = mark === 'veg' ? '#1E8E3E' : '#B3261E';
  return (
    <Box role="img" aria-label={mark === 'veg' ? 'Veg' : 'Non-veg'} sx={{ width: 14, height: 14, flexShrink: 0, border: `1.5px solid ${color}`, borderRadius: '3px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: color }} />
    </Box>
  );
}

interface Draft {
  id?: string;
  name: string;
  questionId: string;
  mark: MenuMark | null;
  unit: string;
  price: string;
  available: boolean;
}

/**
 * Catering > Menu: the catering items (not Food Items), grouped by the form's menu sections. The customer page shows each section's
 * available items (names and veg / non-veg marks). Unit and price are for the team: Agreed items fill them in.
 */
export default function MenuTab({ token, onToast }: { token: string | null; onToast: (t: string) => void }) {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [items, setItems] = useState<CateringMenuItem[]>([]);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [mark, setMark] = useState<'all' | MenuMark>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [removing, setRemoving] = useState<CateringMenuItem | null>(null);

  const auth = useMemo(() => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }), [token]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${CATERING_API}/menu`, { headers: auth, cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load');
      setSections(json.data.sections);
      setItems(json.data.items);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    }
  }, [token, auth]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!draft || !token) return;
    setSaving(true);
    setDraftError('');
    try {
      const res = await fetch(draft.id ? `${CATERING_API}/menu/${draft.id}` : `${CATERING_API}/menu`, {
        method: draft.id ? 'PUT' : 'POST',
        headers: auth,
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      setDraft(null);
      onToast(draft.id ? 'Item saved' : 'Item added');
      void load();
    } catch (e) {
      setDraftError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const quick = async (item: CateringMenuItem, change: Partial<CateringMenuItem>) => {
    const next = { ...item, ...change };
    setItems((list) => list.map((i) => (i.id === item.id ? next : i)));
    const res = await fetch(`${CATERING_API}/menu/${item.id}`, { method: 'PUT', headers: auth, body: JSON.stringify(next) });
    if (!res.ok) {
      onToast('Could not save');
      void load();
    }
  };

  const move = async (item: CateringMenuItem, dir: 'up' | 'down') => {
    await fetch(`${CATERING_API}/menu/${item.id}`, { method: 'PATCH', headers: auth, body: JSON.stringify({ move: dir }) });
    void load();
  };

  const remove = async () => {
    if (!removing) return;
    const res = await fetch(`${CATERING_API}/menu/${removing.id}`, { method: 'DELETE', headers: auth });
    setRemoving(null);
    onToast(res.ok ? 'Item deleted' : 'Could not delete');
    void load();
  };

  if (!sections) return error ? <Alert severity="error">{error}</Alert> : <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>;

  const words = norm(query).split(' ').filter(Boolean);
  const visible = (i: CateringMenuItem) => (mark === 'all' || i.mark === mark) && words.every((w) => norm(i.name).includes(w));
  const unpriced = items.filter((i) => i.price === null).length;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Typography sx={{ fontSize: 14, color: '#6B7280' }}>
        Catering items only (not Food Items). Customers see the names and veg / non-veg marks of the available items in each section; unit and price are only for the team and fill in Agreed items.
        {unpriced > 0 ? ` ${unpriced} item${unpriced === 1 ? '' : 's'} have no price yet.` : ''} Sections are set in the Form tab.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField size="small" placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} sx={{ flex: '1 1 220px' }} InputProps={{ startAdornment: <InputAdornment position="start"><IconSearch size={16} /></InputAdornment> }} />
        <ToggleButtonGroup exclusive size="small" value={mark} onChange={(_, v) => v && setMark(v)} sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 1.5 } }}>
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="veg">Veg</ToggleButton>
          <ToggleButton value="nonveg">Non-veg</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {sections.length === 0 && <Alert severity="info">There are no menu sections. Add one in the Form tab (Add menu section).</Alert>}

      {sections.map((section) => {
        const all = items.filter((i) => i.questionId === section.id);
        const shown = all.filter(visible);
        if ((words.length || mark !== 'all') && shown.length === 0) return null;
        return (
          <Paper key={section.id} variant="outlined" sx={{ p: { xs: 1.25, sm: 2 }, borderRadius: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1 }}>
              <Typography sx={{ fontWeight: 800 }}>
                {section.label} <Box component="span" sx={{ color: '#9CA3AF', fontWeight: 600 }}>· {all.length}</Box>
              </Typography>
              <Button size="small" startIcon={<IconPlus size={15} />} onClick={() => { setDraftError(''); setDraft({ name: '', questionId: section.id, mark: 'veg', unit: '', price: '', available: true }); }}>
                Add item
              </Button>
            </Box>
            {shown.length === 0 && <Typography sx={{ fontSize: 14, color: '#6B7280' }}>No items. This section is hidden from customers until it has one.</Typography>}
            {shown.map((item, index) => (
              <Box key={item.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, borderTop: index ? '1px solid #F3F4F6' : 'none', opacity: item.available ? 1 : 0.55 }}>
                <MarkDot mark={item.mark} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontSize: 14.5, fontWeight: 600, overflowWrap: 'anywhere' }}>{item.name}</Typography>
                  <Typography sx={{ fontSize: 12.5, color: item.price === null ? '#B45309' : '#6B7280' }}>
                    {item.price === null ? 'No price' : `${formatMoney(item.price)}${item.unit ? ` / ${item.unit}` : ''}`}
                    {item.available ? '' : ' · hidden from customers'}
                  </Typography>
                </Box>
                <Tooltip title={item.available ? 'Available (shown to customers)' : 'Not available (hidden)'}>
                  {/* the span takes the tooltip's label, so the switch keeps its own ("<item> available") */}
                  <span>
                    <Switch size="small" checked={item.available} onChange={(e) => void quick(item, { available: e.target.checked })} slotProps={{ input: { role: 'switch', 'aria-label': `${item.name} available` } }} />
                  </span>
                </Tooltip>
                <IconButton size="small" aria-label="Move up" disabled={index === 0 || shown.length !== all.length} onClick={() => void move(item, 'up')} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}><IconArrowUp size={16} /></IconButton>
                <IconButton size="small" aria-label="Move down" disabled={index === shown.length - 1 || shown.length !== all.length} onClick={() => void move(item, 'down')} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}><IconArrowDown size={16} /></IconButton>
                <IconButton size="small" aria-label={`Edit ${item.name}`} onClick={() => { setDraftError(''); setDraft({ ...item, price: item.price === null ? '' : String(item.price) }); }}><IconPencil size={17} /></IconButton>
              </Box>
            ))}
          </Paper>
        );
      })}

      <Dialog open={Boolean(draft)} onClose={() => !saving && setDraft(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>{draft?.id ? 'Edit item' : 'Add item'}</DialogTitle>
        {draft && (
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
            <TextField label="Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} inputProps={{ maxLength: LIMITS.option }} autoFocus />
            <TextField select label="Section" value={draft.questionId} onChange={(e) => setDraft({ ...draft, questionId: e.target.value })}>
              {sections.map((s) => <MenuItem key={s.id} value={s.id}>{s.label}</MenuItem>)}
            </TextField>
            <ToggleButtonGroup exclusive fullWidth size="small" value={draft.mark ?? ''} onChange={(_, v) => setDraft({ ...draft, mark: v === 'veg' || v === 'nonveg' ? v : null })} sx={{ '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, gap: 1 } }}>
              <ToggleButton value="veg"><MarkDot mark="veg" /> Veg</ToggleButton>
              <ToggleButton value="nonveg"><MarkDot mark="nonveg" /> Non-veg</ToggleButton>
            </ToggleButtonGroup>
            <Box sx={{ display: 'flex', gap: 1.5 }}>
              <TextField label="Price" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} error={parseMoney(draft.price) === undefined} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} inputProps={{ inputMode: 'decimal' }} sx={{ flex: 1 }} helperText="Team only" />
              <TextField label="Per" placeholder="tray" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} inputProps={{ maxLength: LIMITS.unit }} sx={{ flex: 1 }} helperText="tray, pcs, person…" />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography sx={{ fontSize: 14 }}>Shown to customers</Typography>
              <Switch checked={draft.available} onChange={(e) => setDraft({ ...draft, available: e.target.checked })} />
            </Box>
            {draftError && <Alert severity="error">{draftError}</Alert>}
          </DialogContent>
        )}
        <DialogActions sx={{ px: 3, pb: 2, justifyContent: draft?.id ? 'space-between' : 'flex-end' }}>
          {draft?.id && (
            <Button color="error" startIcon={<IconTrash size={16} />} onClick={() => { const it = items.find((i) => i.id === draft.id) ?? null; setDraft(null); setRemoving(it); }}>
              Delete
            </Button>
          )}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
            <Button variant="contained" onClick={() => void save()} disabled={saving} sx={DARK}>{saving ? 'Saving…' : 'Save'}</Button>
          </Box>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this item?</DialogTitle>
        <DialogContent><Typography>“{removing?.name}” leaves the menu and the customer page. Requests already sent keep it. To hide it for a while, switch off Available instead.</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>Keep</Button>
          <Button color="error" variant="contained" onClick={() => void remove()}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
