'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Autocomplete, Box, Button, CircularProgress, Paper, TextField, Typography } from '@mui/material';
import { CATERING_API, DARK } from './shared';

export interface DefaultItem {
  id: string;
  name: string;
  price?: number;
  /** nothing was chosen: the food item named Party Combo is used */
  isDefault?: boolean;
}
interface Option extends DefaultItem {
  price: number;
}

/**
 * Catering > Form, top: the food item a catering offline order starts with (for example Party Combo). Create offline order puts it in
 * the order once, priced at the request's agreed total; the admin can still change the price or use other items.
 */
export default function DefaultItemPicker({ token, value, onChange }: { token: string | null; value: DefaultItem | null; onChange: (v: DefaultItem | null) => void }) {
  const [picked, setPicked] = useState<DefaultItem | null>(value);
  const [input, setInput] = useState('');
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const seq = useRef(0);

  // the box shows the item in use (Party Combo when nothing was chosen)
  useEffect(() => {
    setPicked(value);
    setInput(value?.name ?? '');
  }, [value]);

  // search food items by name (a short pause after typing; only the newest answer is used)
  useEffect(() => {
    if (!token) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${CATERING_API}/settings?search=${encodeURIComponent(input)}`, { headers: { Authorization: `Bearer ${token}` } });
        const json = await res.json();
        if (mine === seq.current) setOptions(res.ok ? json.data.items : []);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [input, token]);

  const save = async (next: DefaultItem | null) => {
    if (!token) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`${CATERING_API}/settings`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultItemId: next ? next.id : null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      onChange(json.data.defaultItem);
      setMessage({ ok: true, text: next ? `Catering offline orders now start with ${next.name}.` : 'No default item: catering offline orders start empty.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Failed to save' });
    } finally {
      setSaving(false);
    }
  };

  const changed = (picked?.id ?? '') !== (value?.id ?? '');

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, mb: 1.5 }}>
      <Typography sx={{ fontWeight: 800 }}>Default item for catering orders</Typography>
      <Typography sx={{ fontSize: 13, color: '#6B7280', mb: 1.25 }}>
        Create offline order (inside a request) starts with this item, priced at the agreed total. You can still change the price or add other items. Without a choice here it is the food item named Party Combo. It does not need to be on the website menu or in a category.
        {value?.isDefault ? ' Now using Party Combo.' : ''}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <Autocomplete<Option | DefaultItem, false, false, false>
          options={options}
          value={picked}
          loading={loading}
          onChange={(_, v) => {
            setPicked(v ? { id: v.id, name: v.name } : null);
            setInput(v?.name ?? '');
          }}
          inputValue={input}
          onInputChange={(_, v, reason) => {
            if (reason === 'input' || reason === 'clear') setInput(v);
          }}
          getOptionLabel={(o) => o.name}
          isOptionEqualToValue={(o, v) => o.id === v.id}
          filterOptions={(o) => o}
          renderOption={(props, o) => {
            const { key, ...rest } = props as typeof props & { key: string };
            return (
              <li key={key} {...rest}>
                {o.name}
                {typeof o.price === 'number' ? <Box component="span" sx={{ color: '#6B7280', ml: 1 }}>${o.price.toFixed(2)}</Box> : null}
              </li>
            );
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              size="small"
              label="Food item"
              placeholder="Search, e.g. Party Combo"
              InputProps={{ ...params.InputProps, endAdornment: <>{loading ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</> }}
            />
          )}
          sx={{ flex: '1 1 260px', maxWidth: 420 }}
        />
        <Button variant="contained" disabled={!changed || saving} onClick={() => void save(picked)} sx={DARK}>{saving ? 'Saving…' : 'Save'}</Button>
      </Box>
      {message && <Alert severity={message.ok ? 'success' : 'error'} sx={{ mt: 1.25 }} onClose={() => setMessage(null)}>{message.text}</Alert>}
    </Paper>
  );
}
