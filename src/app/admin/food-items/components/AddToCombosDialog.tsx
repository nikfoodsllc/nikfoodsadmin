'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
  InputLabel,
  MenuItem,
  Select,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { cleanQuantity, optionLabel, type PlacementMode } from '@/utils/comboPlacement';

interface ComboRow {
  _id: string;
  name: string;
  available: boolean;
  sections: Array<{ title: string; maxSelection: number | null; options: Array<{ label: string; isDefault: boolean; isThisDish: boolean }> }>;
  guess: number;
}

interface Pick {
  sectionIndex: number;
  mode: PlacementMode;
}

interface Props {
  open: boolean;
  item: { _id: string; name: string } | null;
  token: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Food Items > a dish > Add to combos: put the dish into several combos at once, replacing the section's dish or adding it as a choice. */
export default function AddToCombosDialog({ open, item, token, onClose, onSaved }: Props) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sizes, setSizes] = useState<string[]>([]);
  const [portion, setPortion] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [combos, setCombos] = useState<ComboRow[]>([]);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open || !item || !token) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setPicks({});
    setSearch('');
    setQuantity('1');
    fetch(`/api/admin/food-items/combo-placement?itemId=${encodeURIComponent(item._id)}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error || 'Could not load the combos');
        const list: string[] = json.data.dish.sizes;
        setSizes(list);
        // the middle size is the usual combo size (12Oz of 8/12/16); a single size is just that one
        setPortion(list[Math.floor((list.length - 1) / 2)] ?? '');
        setCombos(json.data.combos);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, item, token]);

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return combos.filter((c) => picks[c._id] || words.every((w) => c.name.toLowerCase().includes(w)));
  }, [combos, search, picks]);

  const toggle = (c: ComboRow) => {
    setPicks((prev) => {
      const next = { ...prev };
      if (next[c._id]) delete next[c._id];
      else next[c._id] = { sectionIndex: Math.max(0, c.guess), mode: 'replace' };
      return next;
    });
  };

  const setPick = (id: string, patch: Partial<Pick>) => setPicks((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const count = Object.keys(picks).length;
  const qty = cleanQuantity(quantity);
  const newLabel = item ? optionLabel(item.name, portion, qty) : '';

  const save = async () => {
    if (!item || !token || count === 0) return;
    setSaving(true);
    setError('');
    try {
      const placements = Object.entries(picks).map(([comboId, p]) => {
        const combo = combos.find((c) => c._id === comboId);
        return { comboId, sectionIndex: p.sectionIndex, sectionTitle: combo?.sections[p.sectionIndex]?.title ?? '', mode: p.mode };
      });
      const res = await fetch('/api/admin/food-items/combo-placement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ itemId: item._id, portion, quantity: qty, placements }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not update the combos');
      onSaved(`${newLabel} saved to ${count} combo${count === 1 ? '' : 's'}`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the combos');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullScreen={phone} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pb: 1 }}>Add {item?.name} to combos</DialogTitle>
      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 } }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        ) : (
          <>
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
            <Box sx={{ display: 'flex', gap: 1.5, mb: 2 }}>
              {sizes.length > 1 || sizes[0] ? (
                <FormControl size="small" sx={{ flex: 1, minWidth: 0 }}>
                  <InputLabel id="atc-size">Size</InputLabel>
                  <Select labelId="atc-size" label="Size" value={portion} onChange={(e) => setPortion(String(e.target.value))}>
                    {sizes.map((s) => (
                      <MenuItem key={s} value={s}>
                        {s}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              ) : null}
              <TextField
                size="small"
                label="Quantity"
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                onBlur={() => setQuantity(String(qty))}
                inputProps={{ min: 1, max: 99, inputMode: 'numeric' }}
                sx={{ width: 110 }}
              />
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Included in the combo price (no extra charge). Replace makes it the only choice and pre-selects it; Add puts it next to the
              current choices.
            </Typography>
            <TextField size="small" fullWidth placeholder="Find a combo" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mb: 1.5 }} />
            {shown.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                {combos.length === 0 ? 'There are no combos yet.' : 'No combo matches.'}
              </Typography>
            )}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {shown.map((c) => {
                const pick = picks[c._id];
                const section = pick ? c.sections[pick.sectionIndex] : null;
                const current = section?.options.map((o) => o.label) ?? [];
                const hasHere = section?.options.some((o) => o.isThisDish) ?? false;
                const others = section?.options.filter((o) => !o.isThisDish).map((o) => o.label) ?? [];
                return (
                  <Box
                    key={c._id}
                    sx={{
                      border: '1px solid',
                      borderColor: pick ? 'primary.main' : 'divider',
                      borderRadius: 2,
                      p: 1,
                      bgcolor: pick ? 'action.hover' : 'background.paper',
                    }}
                  >
                    <Box component="label" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer', minWidth: 0 }}>
                      <Checkbox size="small" checked={!!pick} onChange={() => toggle(c)} disabled={c.sections.length === 0} />
                      <Typography sx={{ fontWeight: 600, fontSize: '0.95rem', minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>{c.name}</Typography>
                      {c.sections.some((s) => s.options.some((o) => o.isThisDish)) && (
                        <Chip size="small" color="success" variant="outlined" label="Has it" sx={{ height: 20, fontSize: 11 }} />
                      )}
                      {!c.available && <Chip size="small" label="Unavailable" sx={{ height: 20, fontSize: 11 }} />}
                    </Box>
                    {c.sections.length === 0 && (
                      <Typography variant="caption" color="text.secondary" sx={{ pl: 5 }}>
                        This combo has no sections.
                      </Typography>
                    )}
                    {pick && section && (
                      <Box sx={{ pl: { xs: 1, sm: 5 }, pr: 1, pb: 1, display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                          <FormControl size="small" sx={{ flex: '1 1 180px', minWidth: 0 }}>
                            <InputLabel id={`atc-sec-${c._id}`}>Section</InputLabel>
                            <Select
                              labelId={`atc-sec-${c._id}`}
                              label="Section"
                              value={pick.sectionIndex}
                              onChange={(e) => setPick(c._id, { sectionIndex: Number(e.target.value) })}
                            >
                              {c.sections.map((s, i) => (
                                <MenuItem key={i} value={i}>
                                  {s.title || `Section ${i + 1}`}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <ToggleButtonGroup
                            size="small"
                            exclusive
                            value={pick.mode}
                            onChange={(_, v) => v && setPick(c._id, { mode: v })}
                            aria-label={`Replace or add in ${c.name}`}
                          >
                            <ToggleButton value="replace" sx={{ px: 1.5, textTransform: 'none' }}>
                              Replace
                            </ToggleButton>
                            <ToggleButton value="add" sx={{ px: 1.5, textTransform: 'none' }}>
                              Add
                            </ToggleButton>
                          </ToggleButtonGroup>
                        </Box>
                        <Typography variant="body2" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
                          {pick.mode === 'replace' ? (
                            <>
                              {current.length ? <s>{current.join(', ')}</s> : 'Empty'} → <b style={{ color: theme.palette.text.primary }}>{newLabel}</b>{' '}
                              (pre-selected)
                            </>
                          ) : (
                            <>
                              {others.length ? `${others.join(', ')} + ` : ''}
                              <b style={{ color: theme.palette.text.primary }}>{newLabel}</b>
                              {hasHere ? ' (already here: its size and quantity are updated)' : ''}
                            </>
                          )}
                        </Typography>
                      </Box>
                    )}
                  </Box>
                );
              })}
            </Box>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={saving || loading || count === 0}>
          {saving ? 'Saving…' : count === 0 ? 'Pick combos' : `Save to ${count} combo${count === 1 ? '' : 's'}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
