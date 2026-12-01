'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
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

interface ImportItem {
  _id: string;
  name: string;
}

interface DayDraft {
  heading: string;
  date: string;
  warning?: string;
  rows: Array<{ typed: string; itemId: string | null; level: MatchLevel; on: boolean }>;
}

interface Props {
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
  onApply: (next: Array<{ day: string; items: string[] }>, hide: boolean, summary: { items: number; days: number }) => void;
}

const LEVEL_CHIP: Record<MatchLevel, { label: string; bg: string; fg: string }> = {
  sure: { label: 'Match', bg: '#E6F6EA', fg: '#1B6B34' },
  check: { label: 'Check', bg: '#FFF1D6', fg: '#8A5A00' },
  none: { label: 'Not found', bg: '#FDE7E2', fg: '#A12A14' },
};

const EXAMPLE = 'Wednesday (12/03)\nRajma\nJeera Rice\nMethi Aloo\n\nThursday (12/04)\nLangar Wali Daal\nChapati';

/** Menu Builder > Import menu: paste the week's menu from a notes app, check the matches, put them on the days. */
export default function MenuImportDialog({ open, onClose, items, preferIds, days, value, lockedIds, categoryName, categoryHidden, onApply }: Props) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<DayDraft[] | null>(null);
  const [orphans, setOrphans] = useState<string[]>([]);
  const [mode, setMode] = useState<ImportMode>('replace');
  const [hide, setHide] = useState(true);
  const [readError, setReadError] = useState('');

  const byId = useMemo(() => new Map(items.map((i) => [i._id, i])), [items]);
  const sortedItems = useMemo(() => [...items].sort((a, b) => a.name.localeCompare(b.name)), [items]);
  const openDates = useMemo(() => days.filter((d) => d.enabled).map((d) => d.date), [days]);

  const reset = () => {
    setDrafts(null);
    setOrphans([]);
    setReadError('');
  };
  const close = () => {
    reset();
    setText('');
    onClose();
  };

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
            return { typed, itemId: m.itemId, level: m.level, on: m.itemId !== null };
          }),
        };
      }),
    );
  };

  const setRow = (di: number, ri: number, patch: Partial<DayDraft['rows'][number]>) =>
    setDrafts((prev) => prev && prev.map((d, i) => (i !== di ? d : { ...d, rows: d.rows.map((r, j) => (j === ri ? { ...r, ...patch } : r)) })));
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

  const assignments = (drafts ?? [])
    .filter((d) => d.date)
    .map((d) => ({ date: d.date, itemIds: d.rows.filter((r) => r.on && r.itemId).map((r) => r.itemId!) }))
    .filter((a) => a.itemIds.length > 0 || mode === 'replace');
  const pickedCount = assignments.reduce((n, a) => n + a.itemIds.length, 0);
  const dayWithoutDate = (drafts ?? []).some((d) => !d.date);
  const sameDateTwice = new Set((drafts ?? []).map((d) => d.date).filter(Boolean)).size !== (drafts ?? []).filter((d) => d.date).length;

  const apply = () => {
    const next = applyMenuImport(value, assignments, mode, lockedIds);
    onApply(next, hide && !categoryHidden, { items: pickedCount, days: assignments.length });
    close();
  };

  return (
    <Dialog open={open} onClose={close} fullScreen={phone} fullWidth maxWidth="md">
      <DialogTitle sx={{ pb: 1 }}>Import menu</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 } }}>
        {!drafts ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Paste the menu from your notes. Start each day with its name and, if you like, the date in brackets. Put one item per line.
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
                        <Typography variant="body2" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
                          {r.typed}
                        </Typography>
                        <Chip size="small" label={chip.label} sx={{ display: { sm: 'none' }, height: 20, fontSize: 11, bgcolor: chip.bg, color: chip.fg, fontWeight: 600 }} />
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
                        onChange={(_, v) => setRow(di, ri, v ? { itemId: v._id, level: 'sure', on: true } : { itemId: null, level: 'none', on: false })}
                        renderInput={(params) => <TextField {...params} placeholder="Pick an item" inputProps={{ ...params.inputProps, 'aria-label': `Item for ${r.typed}` }} />}
                        sx={{
                          minWidth: 0,
                          '& .MuiOutlinedInput-root': { bgcolor: r.itemId ? (r.level === 'check' ? '#FFF8EA' : 'transparent') : '#FFF4F1' },
                        }}
                      />
                      <Chip size="small" label={chip.label} sx={{ display: { xs: 'none', sm: 'inline-flex' }, height: 22, fontSize: 11, bgcolor: chip.bg, color: chip.fg, fontWeight: 600 }} />
                    </Box>
                  );
                })}
              </Box>
            ))}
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
            <Button variant="contained" onClick={apply} disabled={dayWithoutDate || sameDateTwice || pickedCount === 0}>
              Put {pickedCount} item{pickedCount === 1 ? '' : 's'} on the menu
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
