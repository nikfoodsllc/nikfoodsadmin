'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Autocomplete, Box, Button, IconButton, InputAdornment, Paper, TextField, Tooltip, Typography } from '@mui/material';
import { IconListCheck, IconPlus, IconShoppingCartPlus, IconTrash } from '@tabler/icons-react';
import { LIMITS, formatMoney, lineTotal, parseMoney, pickedItems, type CateringMenuItem } from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import { CATERING_API, DARK } from './shared';
import type { DefaultItem } from './DefaultItemPicker';

/** a line while it is being typed (numbers stay text until saved) */
interface Draft {
  key: number;
  name: string;
  quantity: string;
  unit: string;
  price: string;
  note: string;
}

let keySeq = 1;
const toDraft = (i: CateringRequestView['items'][number]): Draft => ({ key: keySeq++, name: i.name, quantity: String(i.quantity), unit: i.unit, price: i.price === null ? '' : String(i.price), note: i.note });
const emptyDraft = (name = '', from?: CateringMenuItem): Draft => ({
  key: keySeq++,
  name,
  quantity: '1',
  unit: from?.unit ?? '',
  price: from && from.price !== null ? String(from.price) : '',
  note: '',
});
const key = (s: string) => s.trim().toLowerCase();
const plain = (list: Draft[]) => JSON.stringify(list.filter((d) => d.name.trim()).map(({ name, quantity, unit, price, note }) => ({ name: name.trim(), quantity, unit, price, note })));

/**
 * The final agreed items of a catering request: free text (not linked to Food Items), quantity, unit, price each; the total adds the
 * priced lines. Create offline order opens Create Offline Order with this customer, address and day filled in, and the default item
 * (Form tab) at the agreed total; the admin picks other items and prices there as needed.
 */
export default function AgreedItems({ request, token, onSaved, onToast, defaultItem }: { request: CateringRequestView; token: string | null; onSaved: (r: CateringRequestView) => void; onToast: (t: string) => void; defaultItem: DefaultItem | null }) {
  const router = useRouter();
  const [items, setItems] = useState<Draft[]>(() => request.items.map(toDraft));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // the Catering Menu: its unit and price fill a line when the item is picked
  const [menu, setMenu] = useState<CateringMenuItem[]>([]);
  useEffect(() => {
    if (!token) return;
    void fetch(`${CATERING_API}/menu`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => setMenu(j?.data?.items ?? []))
      .catch(() => undefined);
  }, [token]);
  const menuByName = useMemo(() => new Map(menu.map((m) => [key(m.name), m])), [menu]);
  const baseline = useMemo(() => plain(request.items.map(toDraft)), [request.items]);
  const dirty = plain(items) !== baseline;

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

  const picks = pickedItems(request.answers);
  const missingPicks = picks.filter((p) => !items.some((i) => i.name.trim().toLowerCase() === p.item.toLowerCase()));
  const setItem = (key: number, patch: Partial<Draft>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const save = async (): Promise<boolean> => {
    if (!token) return false;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${CATERING_API}/requests/${request.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.filter((i) => i.name.trim()) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      onSaved(json.data);
      setItems(json.data.items.map(toDraft));
      onToast('Agreed items saved');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const createOrder = async () => {
    // keep what was typed, then open Create Offline Order filled from this request
    if (dirty && !(await save())) return;
    router.push(`/admin/create-order?fromCatering=${encodeURIComponent(request.id)}`);
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1.25 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#8A6420' }}>Agreed items</Typography>
        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
          <Tooltip title={missingPicks.length ? 'Adds each menu pick that is not in the list yet' : 'Every pick is already in the list'}>
            <span>
              <Button size="small" startIcon={<IconListCheck size={15} />} disabled={missingPicks.length === 0} onClick={() => setItems((list) => [...list.filter((i) => i.name.trim()), ...missingPicks.map((p) => emptyDraft(p.item, menuByName.get(key(p.item))))])}>
                Add picks{missingPicks.length ? ` (${missingPicks.length})` : ''}
              </Button>
            </span>
          </Tooltip>
          <Button size="small" startIcon={<IconPlus size={15} />} onClick={() => setItems((list) => [...list, emptyDraft()])}>Add item</Button>
        </Box>
      </Box>

      {items.length === 0 ? (
        <Typography sx={{ fontSize: 14, color: '#6B7280' }}>No items yet. Add what was agreed with the customer, with quantities and prices.</Typography>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {items.map((i, index) => {
            const price = parseMoney(i.price);
            const qty = Number(i.quantity || 1);
            const lt = price !== null && price !== undefined && Number.isFinite(qty) ? lineTotal({ quantity: qty, price }) : null;
            return (
              <Box key={i.key} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr 1fr auto', sm: 'minmax(0,3fr) 80px 100px 120px 90px auto' }, gap: 1, alignItems: 'center', pb: 1, borderBottom: index < items.length - 1 ? '1px dashed #E5E7EB' : 'none' }}>
                <Autocomplete
                  freeSolo
                  size="small"
                  options={menu.map((m) => m.name)}
                  inputValue={i.name}
                  onInputChange={(_, v, reason) => {
                    if (reason === 'reset' && !v) return;
                    // picking a menu item fills its unit and price when they are still empty
                    const found = menuByName.get(key(v));
                    setItem(i.key, { name: v, ...(found && !i.unit ? { unit: found.unit } : {}), ...(found && !i.price && found.price !== null ? { price: String(found.price) } : {}) });
                  }}
                  renderInput={(params) => <TextField {...params} label="Item" inputProps={{ ...params.inputProps, maxLength: LIMITS.itemName }} />}
                  sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
                />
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
            <Typography sx={{ fontWeight: 800, fontSize: 20 }}>{formatMoney(total.total)}</Typography>
          </Box>
          {total.unpriced > 0 && <Typography sx={{ textAlign: 'right', fontSize: 12.5, color: '#92400E' }}>{total.unpriced} item{total.unpriced === 1 ? '' : 's'} not priced yet</Typography>}
        </Box>
      )}

      {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}

      <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end', flexWrap: 'wrap', mt: 1.5 }}>
        <Button variant="outlined" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save items'}</Button>
        <Button variant="contained" startIcon={<IconShoppingCartPlus size={17} />} disabled={saving} onClick={() => void createOrder()} sx={DARK}>
          {request.orderId ? 'Create another offline order' : 'Create offline order'}
        </Button>
      </Box>
      <Typography sx={{ fontSize: 12.5, color: '#6B7280', mt: 1, textAlign: 'right' }}>
        {defaultItem ? `The order starts with ${defaultItem.name} at the total; you can change it there.` : 'No Party Combo food item was found and no default item is set (Form tab), so you add the item and its price in Create Offline Order.'}
      </Typography>
      {request.orderId && (
        <Typography sx={{ fontSize: 13.5, mt: 1, textAlign: 'right' }}>
          Offline order <b>{request.orderId}</b> was made from this request.
        </Typography>
      )}
    </Paper>
  );
}
