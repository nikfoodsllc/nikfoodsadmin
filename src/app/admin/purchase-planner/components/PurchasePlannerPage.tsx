'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Paper,
  Snackbar,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  NAME_MAX,
  cleanName,
  distinctNames,
  formatMoney,
  historyOf,
  itemAcrossVendors,
  latestPrices,
  lowestPerItem,
  nameKey,
  parsePrice,
  vendorComparison,
  vendorItems,
  type PurchaseEntry,
} from '@/utils/purchasePlanner';

const API = '/api/admin/purchase-planner';
const DARK = { bgcolor: '#1F1712', '&:hover': { bgcolor: '#3A2A1E' } };
type View = 'item' | 'vendor' | 'compare';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' });

const cell = { py: 1, px: 1.25, fontSize: 14, borderBottom: '1px solid #F1F1F1', verticalAlign: 'top' } as const;
const head = { ...cell, fontSize: 12, fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.03em', bgcolor: '#FAFAF9' } as const;

function Table({ headers, align, phoneHidden, children }: { headers: string[]; align?: ('left' | 'right')[]; phoneHidden?: number[]; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, overflowX: 'auto' }}>
      <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <Box component="th" key={h} sx={{ ...head, textAlign: align?.[i] ?? 'left', ...(phoneHidden?.includes(i) ? { display: { xs: 'none', sm: 'table-cell' } } : {}) }}>{h}</Box>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </Box>
    </Paper>
  );
}

const Td = ({ children, right, sx }: { children: React.ReactNode; right?: boolean; sx?: object }) => (
  <Box component="td" sx={{ ...cell, textAlign: right ? 'right' : 'left', ...sx }}>{children}</Box>
);

const diffText = (d: number | null) => (d === null ? '–' : d === 0 ? 'Same' : d > 0 ? `+${formatMoney(d)}` : `−${formatMoney(-d)}`);
const diffColor = (standing: 'cheapest' | 'pricier' | 'only') => (standing === 'pricier' ? '#B91C1C' : standing === 'cheapest' ? '#166534' : '#9CA3AF');

const Empty = ({ text }: { text: string }) => (
  <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, textAlign: 'center', color: '#6B7280', fontSize: 14 }}>{text}</Paper>
);

interface PickOption {
  name: string;
  isNew: boolean;
}

/**
 * Item / vendor box: opens the list of saved names on click, typing narrows it, and a name that is not in the list
 * can be added ("+ Add new vendor ..."). Capitals and spaces do not make a new name: "costco" picks "Costco".
 */
function NamePicker({ label, value, onChange, options, placeholder, noun }: { label: string; value: string; onChange: (v: string) => void; options: string[]; placeholder: string; noun: string }) {
  const typed = cleanName(value);
  const exact = options.find((o) => nameKey(o) === nameKey(typed));
  const all: PickOption[] = options.map((name) => ({ name, isNew: false }));
  return (
    <Autocomplete<PickOption, false, false, true>
      freeSolo
      openOnFocus
      forcePopupIcon
      autoHighlight
      options={all}
      value={exact ? { name: exact, isNew: false } : typed ? { name: typed, isNew: true } : null}
      inputValue={value}
      onInputChange={(_, v, reason) => {
        if (reason !== 'reset') onChange(v);
      }}
      onChange={(_, v) => onChange(typeof v === 'string' ? v : v?.name ?? '')}
      getOptionLabel={(o) => (typeof o === 'string' ? o : o.name)}
      isOptionEqualToValue={(o, v) => nameKey(o.name) === nameKey(v.name)}
      filterOptions={(list) => {
        // the box already holds a saved name: show the whole list so another one can be picked
        const shown = exact ? list : list.filter((o) => nameKey(o.name).includes(nameKey(typed)));
        return typed && !exact ? [...shown, { name: typed, isNew: true }] : shown;
      }}
      renderOption={(props, o) => {
        const { key, ...rest } = props as typeof props & { key: string };
        return (
          <li key={`${o.isNew ? 'new-' : ''}${key}`} {...rest}>
            {o.isNew ? (
              <Box component="span" sx={{ color: '#1D4ED8', fontWeight: 700 }}>+ Add new {noun} &ldquo;{o.name}&rdquo;</Box>
            ) : (
              o.name
            )}
          </li>
        );
      }}
      noOptionsText={`No ${noun}s yet. Type a name to add one.`}
      sx={{ flex: '1 1 200px', minWidth: 0 }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          size="small"
          placeholder={placeholder}
          inputProps={{ ...params.inputProps, maxLength: NAME_MAX }}
          helperText={typed.length >= 2 && !exact ? `New ${noun}` : ' '}
          FormHelperTextProps={{ sx: { color: '#1D4ED8', fontWeight: 600, mx: 0.5, mt: 0.25 } }}
        />
      )}
    />
  );
}

/**
 * Purchase Planner: write down what an item costs at a vendor (the date is saved by itself), then look prices up
 * by item (every vendor), by vendor (every item) or compare one vendor's prices with the other vendors.
 */
export default function PurchasePlannerPage() {
  const { token, isAuthenticated, loading: authLoading } = useAuth();
  const [entries, setEntries] = useState<PurchaseEntry[] | null>(null);
  const [error, setError] = useState('');
  const [item, setItem] = useState('');
  const [vendor, setVendor] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [note, setNote] = useState('');
  const [view, setView] = useState<View>('item');
  const [pickedItem, setPickedItem] = useState<string | null>(null);
  const [pickedVendor, setPickedVendor] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<PurchaseEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(API, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load the prices.');
      setEntries(json.data as PurchaseEntry[]);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the prices.');
    }
  }, [token]);

  useEffect(() => {
    if (!authLoading && isAuthenticated) void load();
  }, [authLoading, isAuthenticated, load]);

  const all = useMemo(() => entries ?? [], [entries]);
  const latest = useMemo(() => latestPrices(all), [all]);
  const itemNames = useMemo(() => distinctNames(all, 'item'), [all]);
  const vendorNames = useMemo(() => distinctNames(all, 'vendor'), [all]);
  const priceValue = parsePrice(price);
  const canSave = item.trim().length >= 2 && vendor.trim().length >= 2 && priceValue !== null && !saving;

  const save = async () => {
    if (!token || !canSave) return;
    setSaving(true);
    setFormError('');
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        // an existing name typed with other capitals/spaces is saved with the saved spelling
        body: JSON.stringify({
          item: itemNames.find((n) => nameKey(n) === nameKey(item)) ?? item,
          vendor: vendorNames.find((n) => nameKey(n) === nameKey(vendor)) ?? vendor,
          price,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save.');
      setNote(`Saved: ${json.data.item} at ${json.data.vendor}, ${formatMoney(json.data.price)}`);
      setPrice('');
      setItem('');
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!token || !toDelete) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await fetch(`${API}?id=${encodeURIComponent(toDelete.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not delete.');
      setToDelete(null);
      setNote('Price deleted.');
      await load();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete.');
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading || !isAuthenticated) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  const nameBox = (label: string, value: string, set: (v: string) => void, options: string[], placeholder: string, noun: string) => (
    <NamePicker label={label} value={value} onChange={set} options={options} placeholder={placeholder} noun={noun} />
  );

  const history = (list: PurchaseEntry[], title: string) =>
    list.length > 0 && (
      <Box sx={{ mt: 2 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 800, mb: 0.75 }}>{title}</Typography>
        <Table headers={['Date', 'Vendor', 'Price', '']} align={['left', 'left', 'right', 'right']}>
          {list.map((h) => (
            <tr key={h.id}>
              <Td>{formatDate(h.recordedAt)}</Td>
              <Td>{h.vendor}</Td>
              <Td right>{formatMoney(h.price)}</Td>
              <Td right sx={{ py: 0.25, width: 44 }}>
                <Tooltip title="Delete this entry">
                  <IconButton size="small" aria-label={`Delete ${h.item} at ${h.vendor} on ${formatDate(h.recordedAt)}`} onClick={() => { setToDelete(h); setDeleteError(''); }} sx={{ color: '#B91C1C' }}>
                    <IconTrash size={17} />
                  </IconButton>
                </Tooltip>
              </Td>
            </tr>
          ))}
        </Table>
      </Box>
    );

  const picker = (label: string, value: string | null, set: (v: string | null) => void, options: string[]) => (
    <Autocomplete
      options={options}
      value={value}
      onChange={(_, v) => set(v)}
      sx={{ mb: 1.5, maxWidth: 420 }}
      renderInput={(params) => <TextField {...params} label={label} size="small" />}
    />
  );

  const itemView = () => {
    if (!pickedItem) {
      const rows = lowestPerItem(latest);
      if (rows.length === 0) return <Empty text="No prices yet. Add the first one above." />;
      return (
        <Table headers={['Item', 'Lowest price', 'Vendor', 'Vendors']} align={['left', 'right', 'left', 'right']}>
          {rows.map((r) => (
            <Box component="tr" key={r.item} onClick={() => setPickedItem(r.item)} sx={{ cursor: 'pointer', '&:hover': { bgcolor: '#FFFBF5' } }}>
              <Td sx={{ fontWeight: 700 }}>{r.item}</Td>
              <Td right>{formatMoney(r.lowest.price)}</Td>
              <Td>{r.lowest.vendor}</Td>
              <Td right>{r.vendors}</Td>
            </Box>
          ))}
        </Table>
      );
    }
    const rows = itemAcrossVendors(latest, pickedItem);
    if (rows.length === 0) return <Empty text="No prices for this item." />;
    return (
      <>
        <Table headers={['Vendor', 'Price', 'Recorded']} align={['left', 'right', 'left']}>
          {rows.map((r, i) => (
            <tr key={r.vendor}>
              <Td sx={{ fontWeight: 700 }}>
                {r.vendor}
                {i === 0 && rows.length > 1 && <Chip size="small" label="Lowest" sx={{ ml: 1, height: 20, fontSize: 11, fontWeight: 700, bgcolor: '#DCFCE7', color: '#166534' }} />}
              </Td>
              <Td right>{formatMoney(r.price)}</Td>
              <Td>{formatDate(r.recordedAt)}</Td>
            </tr>
          ))}
        </Table>
        {history(historyOf(all, pickedItem), 'Price history')}
      </>
    );
  };

  const vendorView = () => {
    if (!pickedVendor) return <Empty text={vendorNames.length ? 'Choose a vendor to see everything they sell.' : 'No prices yet. Add the first one above.'} />;
    const rows = vendorItems(latest, pickedVendor);
    if (rows.length === 0) return <Empty text="No prices for this vendor." />;
    return (
      <Table headers={['Item', 'Price', 'Recorded']} align={['left', 'right', 'left']}>
        {rows.map((r) => (
          <tr key={r.item}>
            <Td sx={{ fontWeight: 700 }}>{r.item}</Td>
            <Td right>{formatMoney(r.price)}</Td>
            <Td>{formatDate(r.recordedAt)}</Td>
          </tr>
        ))}
      </Table>
    );
  };

  const compareView = () => {
    if (!pickedVendor) return <Empty text={vendorNames.length ? 'Choose a vendor to compare its prices with the other vendors.' : 'No prices yet. Add the first one above.'} />;
    const rows = vendorComparison(latest, pickedVendor);
    if (rows.length === 0) return <Empty text="No prices for this vendor." />;
    const cheaper = rows.filter((r) => r.standing === 'pricier').length;
    return (
      <>
        <Typography sx={{ fontSize: 13.5, color: '#6B7280', mb: 1 }}>
          {cheaper === 0 ? `${pickedVendor} has the lowest price on every item that others also sell.` : `${cheaper} of ${rows.length} item${rows.length === 1 ? '' : 's'} cost less somewhere else.`}
        </Typography>
        <Table headers={['Item', pickedVendor, 'Other vendors', 'Difference']} align={['left', 'right', 'left', 'right']} phoneHidden={[3]}>
          {rows.map((r) => (
            <Box component="tr" key={r.item} sx={{ bgcolor: r.standing === 'pricier' ? '#FEF2F2' : r.standing === 'cheapest' ? '#F0FDF4' : undefined }}>
              <Td sx={{ fontWeight: 700 }}>{r.item}</Td>
              <Td right sx={{ fontWeight: 700 }}>
                {formatMoney(r.mine.price)}
                <Box sx={{ display: { xs: 'block', sm: 'none' }, fontSize: 12.5, whiteSpace: 'nowrap', color: diffColor(r.standing) }}>{diffText(r.difference)}</Box>
              </Td>
              <Td>
                {r.others.length === 0
                  ? <Box component="span" sx={{ color: '#9CA3AF' }}>Only this vendor</Box>
                  : r.others.map((o) => (
                    <Box key={o.vendor} sx={{ whiteSpace: 'nowrap' }}>
                      {o.vendor}: {formatMoney(o.price)}
                    </Box>
                  ))}
              </Td>
              <Td right sx={{ whiteSpace: 'nowrap', fontWeight: 700, color: diffColor(r.standing), display: { xs: 'none', sm: 'table-cell' } }}>{diffText(r.difference)}</Td>
            </Box>
          ))}
        </Table>
      </>
    );
  };

  return (
    <Box sx={{ maxWidth: 1000, mx: 'auto', px: { xs: 0, sm: 1 } }}>
      <Typography sx={{ fontSize: 22, fontWeight: 800 }}>Purchase Planner</Typography>
      <Typography sx={{ fontSize: 13.5, color: '#6B7280', mt: 0.25, mb: 1.5 }}>
        Write down what an item costs at a vendor. The date is saved for you. Older prices stay in the history; the lists use the newest price.
      </Typography>

      <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, mb: 2 }}>
        <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {nameBox('Item', item, setItem, itemNames, 'Choose or type a new item', 'item')}
          {nameBox('Vendor', vendor, setVendor, vendorNames, 'Choose or type a new vendor', 'vendor')}
          <TextField
            label="Price"
            size="small"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
            inputProps={{ inputMode: 'decimal', 'aria-label': 'Price' }}
            InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
            error={price.trim() !== '' && priceValue === null}
            sx={{ flex: '0 1 130px', minWidth: 110 }}
          />
          <Button variant="contained" startIcon={<IconPlus size={18} />} onClick={() => void save()} disabled={!canSave} sx={{ textTransform: 'none', fontWeight: 700, height: 40, flex: { xs: '1 1 100%', sm: '0 0 auto' }, ...DARK }}>
            {saving ? 'Saving…' : 'Add price'}
          </Button>
        </Box>
        {formError && <Alert severity="error" sx={{ mt: 1.25 }}>{formError}</Alert>}
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {!entries && !error ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress size={26} />
        </Box>
      ) : (
        <>
          <Tabs value={view} onChange={(_, v) => setView(v)} variant="fullWidth" sx={{ mb: 1.5, borderBottom: '1px solid #E5E7EB', '& .MuiTab-root': { textTransform: 'none', fontWeight: 700 } }}>
            <Tab value="item" label="By item" />
            <Tab value="vendor" label="By vendor" />
            <Tab value="compare" label="Compare" />
          </Tabs>
          {view === 'item' && (
            <>
              {picker('Item (leave empty to see every item)', pickedItem, setPickedItem, itemNames)}
              {itemView()}
            </>
          )}
          {view === 'vendor' && (
            <>
              {picker('Vendor', pickedVendor, setPickedVendor, vendorNames)}
              {vendorView()}
              {pickedVendor && <Box sx={{ mt: 0 }}>{history(all.filter((e) => e.vendor.toLowerCase() === pickedVendor.toLowerCase()), `Every price from ${pickedVendor}`)}</Box>}
            </>
          )}
          {view === 'compare' && (
            <>
              {picker('Vendor', pickedVendor, setPickedVendor, vendorNames)}
              {compareView()}
            </>
          )}
        </>
      )}

      <Dialog open={Boolean(toDelete)} onClose={deleting ? undefined : () => setToDelete(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this price?</DialogTitle>
        <DialogContent>
          <Typography sx={{ fontSize: 14 }}>
            {toDelete && `${toDelete.item} at ${toDelete.vendor}, ${formatMoney(toDelete.price)} on ${formatDate(toDelete.recordedAt)}. If it was the newest price, the one before it is used again.`}
          </Typography>
          {deleteError && <Alert severity="error" sx={{ mt: 2 }}>{deleteError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setToDelete(null)} disabled={deleting} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void remove()} disabled={deleting} sx={{ textTransform: 'none', fontWeight: 700 }}>{deleting ? 'Deleting…' : 'Delete'}</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(note)} autoHideDuration={3000} onClose={() => setNote('')} message={note} />
    </Box>
  );
}
