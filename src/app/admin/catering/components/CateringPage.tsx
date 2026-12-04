'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  Paper,
  Snackbar,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { IconCalendarEvent, IconCopy, IconExternalLink, IconPlus, IconSearch, IconUsers } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import { CATERING_STATUSES, CATERING_STATUS_LABEL, formatDay, formatMoney, formatPhone, type CateringStatus } from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import RequestDialog from './RequestDialog';
import { CATERING_API, StatusChip, customerPageUrl } from './shared';
import FormEditor from './FormEditor';

const DARK = { bgcolor: '#1F1712', '&:hover': { bgcolor: '#3A2A1E' } };

const received = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Admin > Catering. Orders: every request customers sent from the catering page (and ones the team added), with the final agreed
 * items. Form: the questions and menu choices the customer page shows. Opening /admin/catering?request=CAT-... opens that request
 * (the link in the team email).
 */
export default function CateringPage() {
  const { token, isAuthenticated, loading: authLoading } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const [tab, setTab] = useState<'orders' | 'form'>('orders');
  const [requests, setRequests] = useState<CateringRequestView[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | CateringStatus>('open');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${CATERING_API}/requests`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load');
      setRequests(json.data);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // the team email links to ?request=CAT-...
  const wanted = search.get('request');
  useEffect(() => {
    if (!wanted || !requests) return;
    const found = requests.find((r) => r.requestNo === wanted);
    if (found) setOpenId(found.id);
  }, [wanted, requests]);

  const closeDialog = () => {
    setOpenId(null);
    if (wanted) router.replace('/admin/catering');
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: requests?.length ?? 0, open: 0 };
    for (const r of requests ?? []) {
      c[r.status] = (c[r.status] ?? 0) + 1;
      if (r.status !== 'completed' && r.status !== 'cancelled') c.open += 1;
    }
    return c;
  }, [requests]);

  const shown = useMemo(() => {
    const words = norm(query).split(' ').filter(Boolean);
    return (requests ?? []).filter((r) => {
      if (filter === 'open' && (r.status === 'completed' || r.status === 'cancelled')) return false;
      if (filter !== 'all' && filter !== 'open' && r.status !== filter) return false;
      if (!words.length) return true;
      const hay = norm([r.requestNo, r.contact.name, r.contact.email, r.contact.phone, formatPhone(r.contact.phone), r.location, r.guests, formatDay(r.eventDate), r.eventDate].join(' '));
      return words.every((w) => hay.includes(w));
    });
  }, [requests, filter, query]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(customerPageUrl());
      setToast('Link copied');
    } catch {
      setToast(customerPageUrl());
    }
  };

  const onSaved = (updated: CateringRequestView) => setRequests((list) => (list ?? []).map((r) => (r.id === updated.id ? updated : r)));
  const onDeleted = (id: string) => {
    setRequests((list) => (list ?? []).filter((r) => r.id !== id));
    closeDialog();
    setToast('Request deleted');
  };

  if (authLoading) return <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>;
  if (!isAuthenticated) return null;

  const open = requests?.find((r) => r.id === openId) ?? null;
  const filters: Array<{ key: 'all' | 'open' | CateringStatus; label: string }> = [
    { key: 'open', label: 'Open' },
    ...CATERING_STATUSES.map((s) => ({ key: s, label: CATERING_STATUS_LABEL[s] })),
    { key: 'all', label: 'All' },
  ];

  return (
    <Box sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800 }}>Catering</Typography>
          <Typography sx={{ color: '#6B7280', fontSize: 14 }}>Requests from the catering page and the final agreed orders.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="outlined" size="small" startIcon={<IconCopy size={16} />} onClick={copyLink}>Copy customer link</Button>
          <Button variant="outlined" size="small" startIcon={<IconExternalLink size={16} />} href={customerPageUrl()} target="_blank" rel="noopener">Open page</Button>
        </Box>
      </Box>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: '1px solid #E5E7EB' }}>
        <Tab value="orders" label={`Orders${requests ? ` (${counts.open} open)` : ''}`} />
        <Tab value="form" label="Form" />
      </Tabs>

      {tab === 'form' ? (
        <FormEditor token={token} onSaved={() => setToast('Form saved. The customer page shows it now.')} />
      ) : (
        <>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 1.5 }}>
            <TextField
              size="small"
              placeholder="Search name, phone, email, request #"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: '1 1 260px' }}
              InputProps={{ startAdornment: <InputAdornment position="start"><IconSearch size={16} /></InputAdornment> }}
            />
            <Button variant="contained" startIcon={<IconPlus size={16} />} onClick={() => setAdding(true)} sx={DARK}>Add request</Button>
          </Box>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 2 }}>
            {filters.map((f) => (
              <Chip
                key={f.key}
                label={`${f.label} ${counts[f.key] ?? 0}`}
                onClick={() => setFilter(f.key)}
                variant={filter === f.key ? 'filled' : 'outlined'}
                sx={filter === f.key ? { bgcolor: '#1F1712', color: '#fff', fontWeight: 700 } : { fontWeight: 600 }}
              />
            ))}
          </Box>

          {!requests ? (
            <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
          ) : shown.length === 0 ? (
            <Paper variant="outlined" sx={{ p: 3, borderRadius: 2, textAlign: 'center', color: '#6B7280' }}>
              {requests.length === 0 ? 'No catering requests yet. Share the customer link to get the first one.' : 'No requests match.'}
            </Paper>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {shown.map((r) => (
                <Paper
                  key={r.id}
                  variant="outlined"
                  role="button"
                  tabIndex={0}
                  onClick={() => setOpenId(r.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenId(r.id); } }}
                  sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, cursor: 'pointer', borderLeft: r.status === 'new' ? '4px solid #2563EB' : undefined, '&:hover': { bgcolor: '#FAFAF9' }, '&:focus-visible': { outline: '2px solid #B8893B' } }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: 16, overflowWrap: 'anywhere' }}>{r.contact.name || 'No name'}</Typography>
                      <Typography sx={{ fontSize: 12.5, color: '#6B7280' }}>
                        {r.requestNo} · {r.source === 'admin' ? 'Added by the team' : 'From the website'} · {received(r.createdAt)}
                      </Typography>
                    </Box>
                    <StatusChip status={r.status} />
                  </Box>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, mt: 1, fontSize: 14, color: '#374151' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <IconCalendarEvent size={16} />
                      {r.eventDate ? formatDay(r.eventDate) : 'No date'}
                    </Box>
                    {r.guests && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, maxWidth: '100%' }}>
                        <IconUsers size={16} style={{ flexShrink: 0 }} />
                        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.guests}</Box>
                      </Box>
                    )}
                    {r.items.length > 0 && (
                      <Box sx={{ fontWeight: 700 }}>
                        {formatMoney(r.total)}{r.unpriced ? ` + ${r.unpriced} not priced` : ''} · {r.items.length} item{r.items.length === 1 ? '' : 's'}
                      </Box>
                    )}
                  </Box>
                </Paper>
              ))}
            </Box>
          )}
        </>
      )}

      {open && <RequestDialog key={open.id} request={open} token={token} onClose={closeDialog} onSaved={onSaved} onDeleted={onDeleted} onToast={setToast} />}
      {adding && (
        <AddRequestDialog
          token={token}
          onClose={() => setAdding(false)}
          onAdded={(r) => {
            setRequests((list) => [r, ...(list ?? [])]);
            setAdding(false);
            setFilter('open');
            setOpenId(r.id);
          }}
        />
      )}
      <Snackbar open={Boolean(toast)} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
}

/** A request taken by phone or in person: name and a way to reach them; the rest is filled in after. */
function AddRequestDialog({ token, onClose, onAdded }: { token: string | null; onClose: () => void; onAdded: (r: CateringRequestView) => void }) {
  const [contact, setContact] = useState({ name: '', phone: '', email: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${CATERING_API}/requests`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add');
      onAdded(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 800 }}>Add a catering request</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pt: '8px !important' }}>
        <Typography sx={{ fontSize: 13.5, color: '#6B7280' }}>For a request taken by phone or in person. Fill in the event and the menu after adding it.</Typography>
        <TextField label="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} autoFocus />
        <TextField label="Phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} type="tel" />
        <TextField label="Email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} type="email" />
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving} sx={DARK}>{saving ? 'Adding…' : 'Add'}</Button>
      </DialogActions>
    </Dialog>
  );
}
