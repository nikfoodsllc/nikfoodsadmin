'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { IconArrowRight } from '@tabler/icons-react';
import { formatDateWithDay } from '@/utils/days';
import { pacificToday } from '@/utils/abandonedCheckouts';
import {
  applyMenuImport,
  dateForDay,
  matchLine,
  pickerMatches,
  parseMenuText,
  type ImportMode,
  type MatchLevel,
} from '@/utils/menuImport';
import { comboExtras, comboFamilyKey, type FamilyItem } from '@/utils/comboFamily';
import { optionLabel } from '@/utils/comboPlacement';

type ImportItem = FamilyItem;

interface DayDraft {
  heading: string;
  date: string;
  warning?: string;
  /** extras: what the matched combo brings along (its other sizes and its parts), each can be unticked */
  rows: Array<{ typed: string; itemId: string | null; level: MatchLevel; on: boolean; extras: Array<{ id: string; on: boolean }> }>;
}

interface ComboChangeView {
  key: string;
  date: string;
  comboName: string;
  sectionTitle: string;
  before: Array<{ label: string; isDefault: boolean }>;
  after: Array<{ label: string; isDefault: boolean }>;
  openEarlier: string | null;
}

interface ComboPlacementView {
  key: string;
  date: string;
  comboId: string;
  comboName: string;
}

interface ComboPlan {
  placements: ComboPlacementView[];
  changes: ComboChangeView[];
  stamps: Record<string, string>;
  notSet: string[];
}

interface Props {
  /** admin token, for working out and saving the combo changes */
  token?: string | null;
  open: boolean;
  onClose: () => void;
  /** every item that can go on the menu */
  items: ImportItem[];
  /** items of this category and its sub-categories (they win a close match) */
  preferIds: Set<string>;
  /** the days shown in the builder (today on); open = switched on for the Food Menu */
  days: Array<{ date: string; enabled: boolean }>;
  value: Array<{ day: string; items: string[] }>;
  lockedIds: Set<string>;
  categoryName: string;
  categoryHidden: boolean;
  onApply: (next: Array<{ day: string; items: string[] }>, hide: boolean, summary: { items: number; days: number; combos: number }) => void;
}

const LEVEL_CHIP: Record<MatchLevel, { label: string; bg: string; fg: string }> = {
  sure: { label: 'Match', bg: '#E6F6EA', fg: '#1B6B34' },
  check: { label: 'Check', bg: '#FFF1D6', fg: '#8A5A00' },
  none: { label: 'Not found', bg: '#FDE7E2', fg: '#A12A14' },
};

const EXAMPLE = 'Wednesday (12/03)\nRajma\nJeera Rice\nMethi Aloo\n\nThursday (12/04)\nLangar Wali Daal\nChapati';

/** Menu Builder > Import menu: paste the week's menu from a notes app, check the matches, put them on the days. */
export default function MenuImportDialog({ token, open, onClose, items, preferIds, days, value, lockedIds, categoryName, categoryHidden, onApply }: Props) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<DayDraft[] | null>(null);
  const [orphans, setOrphans] = useState<string[]>([]);
  const [mode, setMode] = useState<ImportMode>('replace');
  const [hide, setHide] = useState(true);
  const [readError, setReadError] = useState('');
  const [comboPlan, setComboPlan] = useState<ComboPlan | null>(null);
  const [comboOn, setComboOn] = useState<Set<string>>(new Set());
  // daily combos ticked to go on their day's menu (key = date:comboId); unticked keys are remembered so a re-plan keeps the choice
  const [placeOff, setPlaceOff] = useState<Set<string>>(new Set());
  const [comboLoading, setComboLoading] = useState(false);
  const [comboError, setComboError] = useState('');
  const [saving, setSaving] = useState(false);
  const planSeq = useRef(0);

  const byId = useMemo(() => new Map(items.map((i) => [i._id, i])), [items]);
  const sortedItems = useMemo(() => [...items].sort((a, b) => a.name.localeCompare(b.name)), [items]);
  const openDates = useMemo(() => days.filter((d) => d.enabled).map((d) => d.date), [days]);

  const reset = () => {
    setDrafts(null);
    setOrphans([]);
    setReadError('');
    setComboPlan(null);
    setComboOn(new Set());
    setPlaceOff(new Set());
    setComboError('');
  };
  const close = () => {
    reset();
    setText('');
    onClose();
  };

  /** an extra as the combo lists it: name, size, quantity and price when not zero (looked up in the matched combo, then its other sizes) */
  const extraLabel = (comboId: string | null, extraId: string) => {
    const name = byId.get(extraId)?.name ?? 'Unknown item';
    const combo = comboId ? byId.get(comboId) : undefined;
    if (!combo) return name;
    const key = comboFamilyKey(combo.name);
    const pool = [combo, ...items.filter((i) => i._id !== combo._id && i.itemType === 'combo' && comboFamilyKey(i.name) === key)];
    for (const c of pool) {
      for (const sec of c.sections ?? []) {
        const o = (sec.selectedItems ?? []).find((x) => String(x?.item ?? '') === extraId);
        if (o) return optionLabel(name, o.portion, o.quantity, o.price);
      }
    }
    return name;
  };
  const extrasFor = (itemId: string | null) => (itemId ? comboExtras(itemId, items).map((id) => ({ id, on: true })) : []);

  const read = () => {
    const parsed = parseMenuText(text);
    if (parsed.days.length === 0) {
      setReadError('No day found. Start each day with its name, for example "Wednesday (12/03)" or "Wednesday".');
      return;
    }
    const today = pacificToday();
    setReadError('');
    setOrphans(parsed.orphanLines);
    setDrafts(
      parsed.days.map((d) => {
        const { date, warning } = dateForDay(d, openDates, today);
        return {
          heading: d.heading,
          date,
          warning,
          rows: d.lines.map((typed) => {
            const m = matchLine(typed, items, preferIds, date ? new Date(`${date}T12:00:00Z`).getUTCDay() : d.weekday);
            const extras = extrasFor(m.itemId);
            // a tie between two sizes of the same combo is not a doubt any more: both go on the menu
            const sizeTie = m.level === 'check' && m.score >= 0.8 && !!m.options[1] && extras.some((x) => x.id === m.options[1]._id);
            return { typed, itemId: m.itemId, level: sizeTie ? 'sure' : m.level, on: m.itemId !== null, extras };
          }),
        };
      }),
    );
  };

  const setRow = (di: number, ri: number, patch: Partial<DayDraft['rows'][number]>) =>
    setDrafts((prev) => prev && prev.map((d, i) => (i !== di ? d : { ...d, rows: d.rows.map((r, j) => (j === ri ? { ...r, ...patch } : r)) })));
  const setExtra = (di: number, ri: number, id: string, on: boolean) =>
    setDrafts((prev) => prev && prev.map((d, i) => (i !== di ? d : { ...d, rows: d.rows.map((r, j) => (j !== ri ? r : { ...r, extras: r.extras.map((x) => (x.id === id ? { ...x, on } : x)) })) })));
  const setDate = (di: number, date: string) =>
    setDrafts((prev) => prev && prev.map((d, i) => (i === di ? { ...d, date, warning: undefined } : d)));

  const counts = useMemo(() => {
    const rows = (drafts ?? []).flatMap((d) => d.rows);
    return {
      sure: rows.filter((r) => r.level === 'sure').length,
      check: rows.filter((r) => r.level === 'check').length,
      none: rows.filter((r) => r.level === 'none').length,
    };
  }, [drafts]);

  const placedOn = (date: string) => (comboPlan?.placements ?? []).filter((p) => p.date === date && !placeOff.has(p.key)).map((p) => p.comboId);
  const assignments = (drafts ?? [])
    .filter((d) => d.date)
    .map((d) => ({
      date: d.date,
      itemIds: [...d.rows.filter((r) => r.on && r.itemId).flatMap((r) => [r.itemId!, ...r.extras.filter((x) => x.on).map((x) => x.id)]), ...placedOn(d.date)],
      // only the lines typed decide the combo changes (parts brought along by a combo do not)
      typedIds: d.rows.filter((r) => r.on && r.itemId).map((r) => r.itemId!),
    }))
    .filter((a) => a.itemIds.length > 0 || mode === 'replace');
  const pickedCount = assignments.reduce((n, a) => n + new Set(a.itemIds).size, 0);
  const dayWithoutDate = (drafts ?? []).some((d) => !d.date);
  const sameDateTwice = new Set((drafts ?? []).map((d) => d.date).filter(Boolean)).size !== (drafts ?? []).filter((d) => d.date).length;

  // the combo changes these days would make: worked out on the server from each item's Combo Slot (only the newest answer counts)
  const planKey = JSON.stringify(assignments.map((a) => [a.date, a.typedIds]));
  useEffect(() => {
    if (!drafts || !token) return;
    const days = JSON.parse(planKey) as Array<[string, string[]]>;
    if (days.length === 0) {
      setComboPlan({ placements: [], changes: [], stamps: {}, notSet: [] });
      return;
    }
    const mine = ++planSeq.current;
    setComboLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/admin/menu-import/combos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ days: days.map(([date, itemIds]) => ({ date, itemIds })) }),
        });
        const json = await res.json();
        if (mine !== planSeq.current) return;
        if (!res.ok) throw new Error(json.error || 'Could not work out the combo changes');
        const plan = { ...json.data, placements: json.data?.placements ?? [] } as ComboPlan;
        setComboPlan(plan);
        setComboOn(new Set(plan.changes.map((c) => c.key)));
        setComboError('');
      } catch (error) {
        if (mine !== planSeq.current) return;
        setComboPlan(null);
        setComboError(error instanceof Error ? error.message : 'Could not work out the combo changes');
      } finally {
        if (mine === planSeq.current) setComboLoading(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [drafts, planKey, token]);

  const comboKeys = (comboPlan?.changes ?? []).filter((c) => comboOn.has(c.key)).map((c) => c.key);

  const apply = async () => {
    if (comboKeys.length > 0) {
      try {
        setSaving(true);
        const res = await fetch('/api/admin/menu-import/combos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ days: assignments.map((a) => ({ date: a.date, itemIds: a.typedIds })), apply: true, keys: comboKeys, stamps: comboPlan?.stamps ?? {} }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Could not save the combo changes');
      } catch (error) {
        setComboError(error instanceof Error ? error.message : 'Could not save the combo changes');
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    const next = applyMenuImport(value, assignments, mode, lockedIds);
    onApply(next, hide && !categoryHidden, { items: pickedCount, days: assignments.length, combos: comboKeys.length });
    close();
  };

  return (
    <Dialog open={open} onClose={close} fullScreen={phone} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 1 }}>Import menu</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 } }}>
        {!drafts ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Paste the menu from your notes. Start each day with its name and, if you like, the date in brackets. Put one item per line. A combo also adds its other sizes and its parts.
              Without a date, a day goes on the next open one after today.
            </Typography>
            <TextField
              multiline
              minRows={phone ? 12 : 14}
              fullWidth
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={EXAMPLE}
              inputProps={{ 'aria-label': 'Menu text', spellCheck: false }}
            />
            {readError && (
              <Alert severity="error" sx={{ mt: 1.5 }}>
                {readError}
              </Alert>
            )}
          </>
        ) : (
          <>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
              {(['sure', 'check', 'none'] as MatchLevel[]).map((l) => (
                <Chip key={l} size="small" label={`${LEVEL_CHIP[l].label}: ${counts[l]}`} sx={{ bgcolor: LEVEL_CHIP[l].bg, color: LEVEL_CHIP[l].fg, fontWeight: 600 }} />
              ))}
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Amber rows are a best guess and red rows found nothing: pick the right item or untick the row.
            </Typography>
            {orphans.length > 0 && (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                Skipped (no day above them): {orphans.join(', ')}
              </Alert>
            )}
            {drafts.map((d, di) => (
              <Box key={di} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: { xs: 1.25, sm: 1.5 }, mb: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mb: 1 }}>
                  <Typography sx={{ fontWeight: 700, flex: '1 1 140px', minWidth: 0, overflowWrap: 'anywhere' }}>{d.heading}</Typography>
                  <FormControl size="small" sx={{ flex: '1 1 220px', minWidth: 0, maxWidth: { sm: 280 } }} error={!d.date}>
                    <InputLabel id={`mi-date-${di}`}>Date</InputLabel>
                    <Select labelId={`mi-date-${di}`} label="Date" value={d.date} onChange={(e) => setDate(di, String(e.target.value))}>
                      {d.date && !days.some((x) => x.date === d.date) && <MenuItem value={d.date}>{formatDateWithDay(d.date)}</MenuItem>}
                      {days.map((x) => (
                        <MenuItem key={x.date} value={x.date}>
                          {formatDateWithDay(x.date)}
                          {x.enabled ? '' : ' (off)'}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
                {d.warning && (
                  <Alert severity={d.date ? 'warning' : 'error'} sx={{ mb: 1, py: 0 }}>
                    {d.warning}
                  </Alert>
                )}
                {d.rows.length === 0 && (
                  <Typography variant="body2" color="text.secondary">
                    No items under this day.
                  </Typography>
                )}
                {d.rows.map((r, ri) => {
                  const chip = LEVEL_CHIP[r.itemId ? r.level : 'none'];
                  return (
                    <Box
                      key={ri}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: 'auto minmax(0, 1fr)', sm: 'auto minmax(0, 0.8fr) auto minmax(0, 1.4fr) auto' },
                        alignItems: 'center',
                        columnGap: 1,
                        rowGap: 0.5,
                        py: 0.75,
                        borderTop: ri ? '1px solid' : 'none',
                        borderColor: 'divider',
                        opacity: r.on ? 1 : 0.55,
                      }}
                    >
                      <Checkbox
                        size="small"
                        checked={r.on}
                        disabled={!r.itemId}
                        onChange={(e) => setRow(di, ri, { on: e.target.checked })}
                        inputProps={{ 'aria-label': `Use ${r.typed}` }}
                        sx={{ gridRow: { xs: 'span 2', sm: 'auto' }, alignSelf: { xs: 'start', sm: 'center' } }}
                      />
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                        <Typography sx={{ color: 'text.secondary', overflowWrap: 'anywhere', fontSize: 15 }}>
                          {r.typed}
                        </Typography>
                        <Chip size="small" label={chip.label} sx={{ display: { sm: 'none' }, height: 22, fontSize: 12.5, bgcolor: chip.bg, color: chip.fg, fontWeight: 600 }} />
                      </Box>
                      <Box sx={{ display: { xs: 'none', sm: 'flex' }, color: 'text.disabled' }}>
                        <IconArrowRight size={16} />
                      </Box>
                      <Autocomplete
                        size="small"
                        options={sortedItems}
                        value={r.itemId ? byId.get(r.itemId) ?? null : null}
                        getOptionLabel={(o) => o.name}
                        filterOptions={(opts, st) => opts.filter((o) => pickerMatches(o.name, st.inputValue)).slice(0, 80)}
                        isOptionEqualToValue={(a, b) => a._id === b._id}
                        onChange={(_, v) => setRow(di, ri, v ? { itemId: v._id, level: 'sure', on: true, extras: extrasFor(v._id) } : { itemId: null, level: 'none', on: false, extras: [] })}
                        renderInput={(params) => <TextField {...params} placeholder="Pick an item" inputProps={{ ...params.inputProps, 'aria-label': `Item for ${r.typed}` }} />}
                        sx={{
                          minWidth: 0,
                          '& .MuiOutlinedInput-root': { bgcolor: r.itemId ? (r.level === 'check' ? '#FFF8EA' : 'transparent') : '#FFF4F1' },
                        }}
                      />
                      <Chip size="small" label={chip.label} sx={{ display: { xs: 'none', sm: 'inline-flex' }, height: 24, fontSize: 12.5, bgcolor: chip.bg, color: chip.fg, fontWeight: 600 }} />
                      {r.extras.length > 0 && (
                        <Box sx={{ gridColumn: { xs: '2 / -1', sm: '2 / -1' }, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, rowGap: 0, minWidth: 0 }}>
                          <Typography color="text.secondary" sx={{ mr: 0.5, fontSize: 14 }}>
                            Also adds:
                          </Typography>
                          {r.extras.map((x) => (
                            <FormControlLabel
                              key={x.id}
                              disabled={!r.on}
                              sx={{ mr: 0, minWidth: 0, '& .MuiFormControlLabel-label': { fontSize: 15, overflowWrap: 'anywhere' } }}
                              control={<Checkbox size="small" checked={x.on} onChange={(e) => setExtra(di, ri, x.id, e.target.checked)} sx={{ p: 0.5 }} />}
                              label={extraLabel(r.itemId, x.id)}
                            />
                          ))}
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Box>
            ))}
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: { xs: 1.25, sm: 1.5 }, mb: 1.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 17 }}>Combos</Typography>
                {comboLoading && <CircularProgress size={14} />}
              </Box>
              <Typography color="text.secondary" sx={{ mb: 1, fontSize: 14.5 }}>
                From each item&apos;s Combo Slot: the first veg curry, vegetable and non-veg dish of a day go into that day&apos;s combos, more become extra choices. Ticked combos go on their day&apos;s menu, and ticked changes are saved to the combos when you press the button below.
              </Typography>
              {comboError && (
                <Alert severity="error" sx={{ mb: 1 }}>
                  {comboError}
                </Alert>
              )}
              {(comboPlan?.placements ?? []).length > 0 && (
                <Box sx={{ mb: 1 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: 15 }}>Put on the menu</Typography>
                  {(comboPlan?.placements ?? []).map((p) => (
                    <FormControlLabel
                      key={p.key}
                      sx={{ display: 'flex', mr: 0, alignItems: 'flex-start', '& .MuiFormControlLabel-label': { fontSize: 15, overflowWrap: 'anywhere', pt: 0.5 } }}
                      control={
                        <Checkbox
                          size="small"
                          checked={!placeOff.has(p.key)}
                          onChange={(e) => setPlaceOff((prev) => { const n = new Set(prev); if (e.target.checked) n.delete(p.key); else n.add(p.key); return n; })}
                        />
                      }
                      label={`${formatDateWithDay(p.date)} · ${p.comboName}`}
                    />
                  ))}
                </Box>
              )}
              {comboPlan && comboPlan.changes.length === 0 && !comboLoading && (
                <Typography variant="body2" color="text.secondary">
                  No combo changes.
                </Typography>
              )}
              {(comboPlan?.changes ?? []).map((c) => {
                const extra = c.after.filter((o) => !o.isDefault).map((o) => o.label);
                const was = c.before.find((o) => o.isDefault)?.label ?? c.before[0]?.label;
                return (
                  <Box key={c.key} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.5, py: 0.75, borderTop: '1px solid', borderColor: 'divider', opacity: comboOn.has(c.key) ? 1 : 0.55 }}>
                    <Checkbox
                      size="small"
                      checked={comboOn.has(c.key)}
                      onChange={(e) => setComboOn((prev) => { const n = new Set(prev); if (e.target.checked) n.add(c.key); else n.delete(c.key); return n; })}
                      inputProps={{ 'aria-label': `Change ${c.comboName} ${c.sectionTitle}` }}
                      sx={{ pt: 0.25 }}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600, fontSize: 15.5, overflowWrap: 'anywhere' }}>
                        {formatDateWithDay(c.date)} · {c.comboName}
                      </Typography>
                      <Typography sx={{ fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                        {c.sectionTitle}: <strong>{c.after.find((o) => o.isDefault)?.label}</strong>
                        {was ? <span style={{ color: '#6B7280' }}> (was {was})</span> : null}
                        {extra.length > 0 ? <span style={{ color: '#6B7280' }}>; also a choice: {extra.join(', ')}</span> : null}
                      </Typography>
                      {c.openEarlier && (
                        <Alert severity="warning" sx={{ mt: 0.5, py: 0 }}>
                          {formatDateWithDay(c.openEarlier)} is still open for orders: customers ordering this combo for that day will get the new dishes too.
                        </Alert>
                      )}
                    </Box>
                  </Box>
                );
              })}
              {comboPlan && comboPlan.notSet.length > 0 && (
                <Typography sx={{ display: 'block', mt: 1, fontSize: 14, color: '#8A5A00', overflowWrap: 'anywhere' }}>
                  No Combo Slot yet (left out of the combos): {comboPlan.notSet.join(', ')}. Set it in Food Items.
                </Typography>
              )}
            </Box>
            <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as ImportMode)} sx={{ mt: 0.5 }}>
              <FormControlLabel value="replace" control={<Radio size="small" />} label="Replace what is on these days (locked rows stay)" />
              <FormControlLabel value="add" control={<Radio size="small" />} label="Add to what is already on these days" />
            </RadioGroup>
            {categoryHidden ? (
              <Alert severity="info" sx={{ mt: 1 }}>
                {categoryName} is already hidden from customers.
              </Alert>
            ) : (
              <FormControlLabel
                sx={{ mt: 0.5, alignItems: 'flex-start' }}
                control={<Checkbox size="small" checked={hide} onChange={(e) => setHide(e.target.checked)} sx={{ pt: 0.5 }} />}
                label={`Hide ${categoryName} from customers now, until I make it available again`}
              />
            )}
            {dayWithoutDate && (
              <Alert severity="error" sx={{ mt: 1 }}>
                Pick a date for every day (or switch the day on in Manage Days first).
              </Alert>
            )}
            {sameDateTwice && (
              <Alert severity="error" sx={{ mt: 1 }}>
                Two days are set to the same date.
              </Alert>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, gap: 1, flexWrap: 'wrap' }}>
        {drafts ? (
          <>
            <Button onClick={reset}>Back</Button>
            <Box sx={{ flex: 1 }} />
            <Button onClick={close}>Cancel</Button>
            <Button variant="contained" onClick={apply} disabled={dayWithoutDate || sameDateTwice || pickedCount === 0 || saving || comboLoading}>
              {saving ? 'Saving…' : `Put ${pickedCount} item${pickedCount === 1 ? '' : 's'} on the menu${comboKeys.length ? ` + ${comboKeys.length} combo change${comboKeys.length === 1 ? '' : 's'}` : ''}`}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="contained" onClick={read} disabled={!text.trim()}>
              Read menu
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
