'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  InputAdornment,
  Paper,
  Snackbar,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { IconCalendarEvent, IconCopy, IconExternalLink, IconSearch, IconUsers } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import { formatDay, formatMoney, formatPhone, pickedItems } from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import RequestDialog from './RequestDialog';
import { CATERING_API, customerPageUrl } from './shared';
import FormEditor from './FormEditor';
import MenuTab from './MenuTab';
import DefaultItemPicker, { type DefaultItem } from './DefaultItemPicker';

const received = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Admin > Catering. A data collection page: Requests lists what customers sent from the catering page (read-only summaries).
 * Form: the questions and menu choices the customer page shows. Opening /admin/catering?request=ORD-... opens that request
 * (the link in the team email).
 */
export default function CateringPage() {
  const { token, isAuthenticated, loading: authLoading } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const [tab, setTab] = useState<'orders' | 'menu' | 'form'>('orders');
  const [requests, setRequests] = useState<CateringRequestView[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [defaultItem, setDefaultItem] = useState<DefaultItem | null>(null);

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

  // the item a catering offline order starts with (Form tab)
  useEffect(() => {
    if (!token) return;
    void fetch(`${CATERING_API}/settings`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => setDefaultItem(j?.data?.defaultItem ?? null))
      .catch(() => undefined);
  }, [token]);

  // the team email links to ?request=ORD-...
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

  const shown = useMemo(() => {
    const words = norm(query).split(' ').filter(Boolean);
    return (requests ?? []).filter((r) => {
      if (!words.length) return true;
      const hay = norm([r.requestNo, r.contact.name, r.contact.email, r.contact.phone, formatPhone(r.contact.phone), r.location, r.guests, formatDay(r.eventDate), r.eventDate].join(' '));
      return words.every((w) => hay.includes(w));
    });
  }, [requests, query]);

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

  return (
    <Box sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 1100, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800 }}>Catering</Typography>
          <Typography sx={{ color: '#6B7280', fontSize: 14 }}>Everything customers sent from the catering page.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="outlined" size="small" startIcon={<IconCopy size={16} />} onClick={copyLink}>Copy customer link</Button>
          <Button variant="outlined" size="small" startIcon={<IconExternalLink size={16} />} href={customerPageUrl()} target="_blank" rel="noopener">Open page</Button>
        </Box>
      </Box>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: '1px solid #E5E7EB' }}>
        <Tab value="orders" label={`Requests${requests ? ` (${requests.length})` : ''}`} />
        <Tab value="menu" label="Menu" />
        <Tab value="form" label="Form" />
      </Tabs>

      {tab === 'menu' ? (
        <MenuTab token={token} onToast={setToast} />
      ) : tab === 'form' ? (
        <>
          <DefaultItemPicker token={token} value={defaultItem} onChange={setDefaultItem} />
          <FormEditor token={token} onSaved={() => setToast('Form saved. The customer page shows it now.')} />
        </>
      ) : (
        <>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 2 }}>
            <TextField
              size="small"
              placeholder="Search name, phone, email, request #"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: '1 1 260px' }}
              InputProps={{ startAdornment: <InputAdornment position="start"><IconSearch size={16} /></InputAdornment> }}
            />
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
                  sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, cursor: 'pointer', '&:hover': { bgcolor: '#FAFAF9' }, '&:focus-visible': { outline: '2px solid #B8893B' } }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: 16, overflowWrap: 'anywhere' }}>{r.contact.name || 'No name'}</Typography>
                    <Typography sx={{ fontSize: 12.5, color: '#6B7280' }}>
                      {r.requestNo} · {received(r.createdAt)}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, mt: 1, fontSize: 14, color: '#374151' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <IconCalendarEvent size={16} />
                      {r.eventDate ? formatDay(r.eventDate) : 'No date'}
                      {r.eventTime ? ` · ${r.eventTime}` : ''}
                    </Box>
                    {r.guests && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, maxWidth: '100%' }}>
                        <IconUsers size={16} style={{ flexShrink: 0 }} />
                        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.guests}</Box>
                      </Box>
                    )}
                    {r.service && <Box>{r.service}</Box>}
                    <Box sx={{ fontWeight: 700 }}>
                      {pickedItems(r.answers).length} menu pick{pickedItems(r.answers).length === 1 ? '' : 's'}
                      {r.items.length > 0 ? ` · ${formatMoney(r.total)} agreed` : ''}
                      {r.orderId ? ` · ${r.orderId}` : ''}
                    </Box>
                  </Box>
                </Paper>
              ))}
            </Box>
          )}
        </>
      )}

      {open && <RequestDialog key={open.id} request={open} token={token} onClose={closeDialog} onDeleted={onDeleted} onSaved={onSaved} onToast={setToast} defaultItem={defaultItem} />}
      <Snackbar open={Boolean(toast)} autoHideDuration={3500} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
}
