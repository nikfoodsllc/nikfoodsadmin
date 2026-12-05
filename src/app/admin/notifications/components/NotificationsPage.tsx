'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Paper, Snackbar, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { IconBell, IconClock, IconSend, IconTrash, IconUserCheck, IconUsers } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import AppCustomersTab from './AppCustomersTab';
import AppUpdateCard from './AppUpdateCard';
import OpensSection from './OpensSection';
import SelectCustomersDialog from './SelectCustomersDialog';
import { selectedSendNotice } from '@/utils/pickCustomers';
import { addDays, pacificLocalToIso, pacificText, pacificToday } from '@/utils/communication';

const TITLE_MAX = 40;
const BODY_MAX = 150;

interface Template {
  _id: string;
  name: string;
  title: string;
  body: string;
}
interface Campaign {
  _id: string;
  title: string;
  body: string;
  sentAt: string;
  by: string;
  audience: number;
  sent: number;
  failed: number;
  mode: string;
  selected?: boolean;
  scheduled?: boolean;
}
interface Scheduled {
  _id: string;
  title: string;
  body: string;
  sendAt: string;
  status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'missed' | 'cancelled';
  audience: 'all' | 'specific';
  chosen: number;
  kind?: 'menu' | 'update';
  platform?: 'ios' | 'android';
  by: string;
  error?: string;
}
interface Summary {
  mode: 'off' | 'dry' | 'on';
  customersWithApp: number;
  menu: { subscribers: number; subscribersWithApp: number; reachable: number };
  templates: Template[];
  campaigns: Campaign[];
  scheduled?: { waiting: Scheduled[]; recent: Scheduled[] };
  last7: Array<{ event: string; messages: number; sent: number; failed: number }>;
}

/** The notifications the site sends by itself, and when. The counts come from the last 7 days. */
const AUTOMATIC: Array<{ event: string; label: string; when: string }> = [
  { event: 'confirmed', label: 'Order confirmed', when: 'When the payment goes through.' },
  { event: 'payment_failed', label: "Payment didn't go through", when: 'When a card payment fails on the website or in the app.' },
  { event: 'on_the_way', label: 'Out for delivery', when: 'When the driver is on the way to the customer in OptimoRoute (checked every 5 minutes).' },
  { event: 'delivered', label: 'Delivered', when: 'When the driver completes the stop in OptimoRoute (checked every 5 minutes).' },
  { event: 'rescheduled', label: 'Delivery date changed', when: 'When you press Tell the customer on a moved order.' },
  { event: 'payment_link', label: 'Payment link', when: 'When a payment link is emailed or sent again from Create Order.' },
  { event: 'cart_reminder', label: 'Cart reminder', when: 'About 30 minutes after someone leaves checkout, only if they turned cart reminders on (they are off until the customer chooses).' },
];

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });

/** What the notification looks like on a phone (the real one is drawn by iOS; this is close enough to judge the words). */
function Preview({ title, body }: { title: string; body: string }) {
  return (
    <Box sx={{ bgcolor: '#E9EDF2', borderRadius: 3, p: 1.5 }}>
      <Box sx={{ bgcolor: 'rgba(255,255,255,0.92)', borderRadius: '16px', p: 1.5, display: 'flex', gap: 1.25, alignItems: 'flex-start', boxShadow: '0 1px 4px rgba(0,0,0,0.12)' }}>
        <Box sx={{ width: 38, height: 38, borderRadius: '9px', bgcolor: '#F89C35', color: '#2A1700', fontWeight: 800, fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>n</Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 700, color: '#111827', wordBreak: 'break-word' }}>{title || 'Title'}</Typography>
            <Typography sx={{ fontSize: 12, color: '#6B7280', flexShrink: 0 }}>now</Typography>
          </Box>
          <Typography sx={{ fontSize: 14, color: '#111827', wordBreak: 'break-word' }}>{body || 'Your message appears here.'}</Typography>
        </Box>
      </Box>
    </Box>
  );
}

/** One page for each of the two Mobile App menu items: the push notifications (view send) and the customers who use the app (view customers). */
export default function NotificationsPage({ view = 'send' }: { view?: 'send' | 'customers' }) {
  const router = useRouter();
  const { token, loading: authLoading, isAuthenticated } = useAuth();
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmSend, setConfirmSend] = useState<false | 'first' | 'again'>(false);
  const [againMessage, setAgainMessage] = useState('');
  const [testOpen, setTestOpen] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [notice, setNotice] = useState('');
  const [audience, setAudience] = useState<'all' | 'specific'>('all');
  const [chosen, setChosen] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [timing, setTiming] = useState<'now' | 'later'>('now');
  const [local, setLocal] = useState('');
  const [cancelId, setCancelId] = useState('');
  const tab = view;

  useEffect(() => {
    if (!authLoading && !isAuthenticated) router.push('/login');
  }, [authLoading, isAuthenticated, router]);

  const call = useCallback(
    async (path: string, method = 'GET', payload?: unknown) => {
      const response = await fetch(`/api/admin/notifications/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
      });
      const json = await response.json().catch(() => ({}));
      return { ok: response.ok && json.success !== false, status: response.status, json };
    },
    [token]
  );

  const load = useCallback(async () => {
    if (!token) return;
    const r = await call('summary');
    if (r.ok) {
      setData(r.json.data as Summary);
      setError('');
    } else setError(r.json.error || 'Could not load notifications');
    setLoading(false);
  }, [call, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const picked = useMemo(() => data?.templates.find((t) => t._id === selected) ?? null, [data, selected]);
  const changed = Boolean(picked && (picked.title !== title.trim() || picked.body !== body.trim()));
  const textOk = title.trim().length > 0 && body.trim().length > 0 && title.length <= TITLE_MAX && body.length <= BODY_MAX;

  const choose = (t: Template) => {
    setSelected(t._id);
    setTitle(t.title);
    setBody(t.body);
  };

  const scheduledIso = timing === 'later' ? pacificLocalToIso(local) : null;
  const timeOk = timing === 'now' || Boolean(scheduledIso && Date.parse(scheduledIso) > Date.now() + 2 * 60_000);

  const schedule = async () => {
    setBusy(true);
    const r = await call('scheduled', 'POST', { title, body, sendAt: scheduledIso, ...(audience === 'specific' ? { userIds: chosen } : {}) });
    setBusy(false);
    setConfirmSend(false);
    if (r.ok) {
      setNotice(`Scheduled for ${pacificText(scheduledIso ?? '')}.`);
      setTiming('now');
      setLocal('');
      void load();
    } else setNotice(r.json.error || 'Could not schedule');
  };

  const cancelScheduled = async () => {
    const id = cancelId;
    setBusy(true);
    const r = await call(`scheduled/${id}`, 'DELETE');
    setBusy(false);
    setCancelId('');
    setNotice(r.ok ? 'Cancelled. It will not be sent.' : r.json.error || 'Could not cancel');
    void load();
  };

  const send = async (again: boolean) => {
    if (timing === 'later') return schedule();
    setBusy(true);
    const r = await call('send-menu', 'POST', { title, body, ...(audience === 'specific' ? { userIds: chosen } : again ? { confirmAgain: true } : {}) });
    setBusy(false);
    setConfirmSend(false);
    if (r.ok && audience === 'specific') {
      setNotice(selectedSendNotice(r.json.data as { mode: string; audience: number; skipped: number; unavailable: number; phones: number; sent: number; failed: number }));
      void load();
    } else if (r.ok) {
      const d = r.json.data as { mode: string; audience: number; phones: number; sent: number; failed: number };
      setNotice(d.mode === 'dry' ? `Test run: it would go to ${d.phones} phone${d.phones === 1 ? '' : 's'}. Nothing was sent.` : `Sent to ${d.sent} phone${d.sent === 1 ? '' : 's'}${d.failed ? ` (${d.failed} could not be reached)` : ''}.`);
      void load();
    } else if (r.json.code === 'recent') {
      setAgainMessage(r.json.error);
      setConfirmSend('again');
    } else setNotice(r.json.error || 'Could not send');
  };

  const sendTest = async () => {
    setBusy(true);
    const r = await call('test', 'POST', { email: testEmail, title, body });
    setBusy(false);
    if (r.ok) {
      const d = r.json.data as { mode: string; phones: number; sent: number; failed: number };
      setNotice(d.mode === 'dry' ? `Test run only: it would go to ${d.phones} phone${d.phones === 1 ? '' : 's'}.` : d.sent > 0 ? 'Test notification sent. Look at that phone.' : 'Apple/Expo did not accept it. The phone may have been removed; open the app on it again.');
      setTestOpen(false);
      void load();
    } else setNotice(r.json.error || 'Could not send the test');
  };

  const saveNew = async () => {
    setBusy(true);
    const r = await call('templates', 'POST', { name: saveName, title, body });
    setBusy(false);
    if (r.ok) {
      setSaveOpen(false);
      setSaveName('');
      setNotice('Saved. It is in your list now.');
      await load();
      setSelected((r.json.data as Template)._id);
    } else setNotice(r.json.error || 'Could not save');
  };

  const updatePicked = async () => {
    if (!picked) return;
    setBusy(true);
    const r = await call(`templates/${picked._id}`, 'PUT', { name: picked.name, title, body });
    setBusy(false);
    setNotice(r.ok ? 'Saved.' : r.json.error || 'Could not save');
    if (r.ok) await load();
  };

  const removePicked = async () => {
    if (!picked) return;
    setBusy(true);
    const r = await call(`templates/${picked._id}`, 'DELETE');
    setBusy(false);
    if (r.ok) {
      setSelected('');
      setNotice('Removed.');
      await load();
    } else setNotice(r.json.error || 'Could not remove');
  };

  if (authLoading || !isAuthenticated || !token || loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const reachAll = data?.menu.reachable ?? 0;
  const reach = audience === 'specific' ? chosen.length : reachAll;
  const counts = new Map((data?.last7 ?? []).map((r) => [r.event, r]));

  return (
    <Box sx={{ maxWidth: 900, mx: 'auto', p: { xs: 1.5, sm: 3 } }}>
      <Typography sx={{ fontSize: { xs: 22, sm: 26 }, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
        {view === 'customers' ? <IconUserCheck size={26} /> : <IconBell size={26} />} {view === 'customers' ? 'App Customers' : 'Push Notification'}
      </Typography>
      <Typography sx={{ color: '#6B7280', mb: 2, fontSize: 14 }}>{view === 'customers' ? 'Who uses the NikFoods app and whether their phone allows notifications.' : 'What customers with the NikFoods app get on their phone.'}</Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data?.mode === 'off' && <Alert severity="warning" sx={{ mb: 2 }}>Notifications are switched off on this site, so nothing is sent. They are turned on with the PUSH setting.</Alert>}
      {data?.mode === 'dry' && <Alert severity="info" sx={{ mb: 2 }}>Test mode: the site works out who would get each message but sends nothing.</Alert>}
      {data?.mode === 'on' && <Alert severity="success" sx={{ mb: 2 }}>Notifications are on. {data.customersWithApp} customer{data.customersWithApp === 1 ? '' : 's'} have the app with notifications allowed.</Alert>}


      {tab === 'customers' && <AppCustomersTab call={call} />}

      {tab === 'send' && (
        <>
      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, mb: 2.5, borderRadius: 2 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18 }}>App Notification</Typography>
        <Typography sx={{ color: '#6B7280', fontSize: 14, mb: 1.5 }}>
          {audience === 'specific'
            ? 'Sent only to the customers you choose below. They need the app with notifications allowed.'
            : <>Sent to customers who have the app with notifications allowed and menu alerts on: <b>{reachAll}</b> can get it now ({data?.menu.subscribersWithApp ?? 0} have the app).</>}{' '}
          Write it once: it goes to the iPhone app and the Android app.
        </Typography>

        <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Send to</Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          color="warning"
          value={audience}
          onChange={(_, v: 'all' | 'specific' | null) => {
            if (!v) return;
            setAudience(v);
            if (v === 'specific') setPickerOpen(true);
          }}
          sx={{ mb: 1, maxWidth: 520 }}
          aria-label="Who gets this notification"
        >
          <ToggleButton value="all" sx={{ textTransform: 'none', fontWeight: 700 }}>All customers</ToggleButton>
          <ToggleButton value="specific" sx={{ textTransform: 'none', fontWeight: 700, gap: 0.75 }}>
            <IconUsers size={17} /> Specific customers
          </ToggleButton>
        </ToggleButtonGroup>
        {audience === 'specific' && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
            <Typography sx={{ fontSize: 14, fontWeight: 700 }}>{chosen.length === 0 ? 'No one chosen yet' : `${chosen.length} customer${chosen.length === 1 ? '' : 's'} chosen`}</Typography>
            <Button size="small" onClick={() => setPickerOpen(true)} sx={{ textTransform: 'none', fontWeight: 700 }}>
              {chosen.length === 0 ? 'Choose customers' : 'Change'}
            </Button>
          </Box>
        )}

        <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>When</Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          color="warning"
          value={timing}
          onChange={(_, v: 'now' | 'later' | null) => {
            if (v) setTiming(v);
          }}
          sx={{ mb: 1, maxWidth: 520 }}
          aria-label="When to send"
        >
          <ToggleButton value="now" sx={{ textTransform: 'none', fontWeight: 700, gap: 0.75 }}>
            <IconSend size={17} /> Send now
          </ToggleButton>
          <ToggleButton value="later" sx={{ textTransform: 'none', fontWeight: 700, gap: 0.75 }}>
            <IconClock size={17} /> Schedule
          </ToggleButton>
        </ToggleButtonGroup>
        {timing === 'later' && (
          <Box sx={{ mb: 1.5 }}>
            <TextField label="Send at (Pacific time)" type="datetime-local" size="small" value={local} onChange={(e) => setLocal(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: '100%', maxWidth: 260 }} />
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mt: 1 }}>
              {[['Tomorrow 9 AM', '09:00'], ['Tomorrow 12 PM', '12:00'], ['Tomorrow 5 PM', '17:00']].map(([label, time]) => (
                <Chip key={time} label={label} size="small" variant="outlined" onClick={() => setLocal(`${addDays(pacificToday(), 1)}T${time}`)} sx={{ fontWeight: 600 }} />
              ))}
            </Box>
            {local && !timeOk && <Typography sx={{ color: '#B91C1C', fontSize: 13, mt: 0.75 }}>Pick a time at least 2 minutes from now.</Typography>}
            {scheduledIso && timeOk && (
              <Typography sx={{ color: '#6B7280', fontSize: 13, mt: 0.75 }}>
                Goes out {pacificText(scheduledIso)} Pacific{audience === 'all' ? ' to everyone who can get it at that time' : ''}.
              </Typography>
            )}
          </Box>
        )}

        <Typography sx={{ fontSize: 13, fontWeight: 700, mb: 0.75 }}>Your saved texts</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1.5 }}>
          {data?.templates.map((t) => (
            <Chip key={t._id} label={t.name} onClick={() => choose(t)} color={selected === t._id ? 'warning' : 'default'} variant={selected === t._id ? 'filled' : 'outlined'} sx={{ fontWeight: 600 }} />
          ))}
        </Box>

        <TextField fullWidth label="Title" value={title} onChange={(e) => setTitle(e.target.value)} size="small" sx={{ mb: 1.5 }} error={title.length > TITLE_MAX} helperText={`${title.length}/${TITLE_MAX}`} slotProps={{ htmlInput: { 'aria-label': 'Notification title' } }} />
        <TextField fullWidth multiline minRows={2} label="Message" value={body} onChange={(e) => setBody(e.target.value)} size="small" error={body.length > BODY_MAX} helperText={`${body.length}/${BODY_MAX}`} sx={{ mb: 1.5 }} slotProps={{ htmlInput: { 'aria-label': 'Notification message' } }} />

        <Preview title={title} body={body} />

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 2 }}>
          <Button variant="contained" color="warning" startIcon={timing === 'later' ? <IconClock size={18} /> : <IconSend size={18} />} disabled={!textOk || busy || reach === 0 || data?.mode === 'off' || !timeOk} onClick={() => setConfirmSend('first')} sx={{ textTransform: 'none', fontWeight: 700 }}>
            {timing === 'later' ? 'Schedule' : 'Send'} to {reach} customer{reach === 1 ? '' : 's'}
          </Button>
          <Button variant="outlined" color="warning" disabled={!textOk || busy || data?.mode === 'off'} onClick={() => setTestOpen(true)} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Send a test
          </Button>
          <Button variant="text" disabled={!textOk || busy} onClick={() => setSaveOpen(true)} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Save as new text
          </Button>
          {picked && (
            <>
              <Button variant="text" disabled={!changed || !textOk || busy} onClick={updatePicked} sx={{ textTransform: 'none', fontWeight: 700 }}>
                Update “{picked.name}”
              </Button>
              <Button variant="text" color="error" startIcon={<IconTrash size={16} />} disabled={busy} onClick={removePicked} sx={{ textTransform: 'none' }}>
                Delete
              </Button>
            </>
          )}
        </Box>
        {audience === 'all' && reach === 0 && <Typography sx={{ color: '#92400E', fontSize: 13, mt: 1 }}>Nobody can get this yet: it needs a customer who has the app, has notifications allowed, and has menu alerts on.</Typography>}
        {audience === 'specific' && chosen.length === 0 && <Typography sx={{ color: '#92400E', fontSize: 13, mt: 1 }}>Choose at least one customer to send to.</Typography>}
      </Paper>

      {((data?.scheduled?.waiting.length ?? 0) > 0 || (data?.scheduled?.recent.length ?? 0) > 0) && (
        <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, mb: 2.5, borderRadius: 2 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 18, mb: 0.5 }}>Scheduled</Typography>
          <Typography sx={{ color: '#6B7280', fontSize: 14, mb: 1 }}>Each goes out within a minute of its time. Cancel one any time before then.</Typography>
          {data?.scheduled?.waiting.length === 0 && <Typography sx={{ color: '#9CA3AF', fontSize: 14 }}>Nothing waiting.</Typography>}
          {data?.scheduled?.waiting.map((sc, i) => (
            <Box key={sc._id} sx={{ py: 1.1, borderTop: i === 0 ? 'none' : '1px solid #F3F4F6', display: 'flex', gap: 1.5, alignItems: 'flex-start', justifyContent: 'space-between' }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#B45309' }}>{pacificText(sc.sendAt)}{sc.status === 'sending' ? ' · sending now' : ''}</Typography>
                <Typography sx={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-word' }}>{sc.title}</Typography>
                <Typography sx={{ fontSize: 13, color: '#374151', wordBreak: 'break-word' }}>{sc.body}</Typography>
                <Typography sx={{ fontSize: 12, color: '#6B7280' }}>
                  {sc.kind === 'update'
                    ? `App update · ${sc.platform === 'android' ? 'Android' : 'iPhone'} phones on an older version`
                    : sc.audience === 'specific'
                      ? `To ${sc.chosen} chosen customer${sc.chosen === 1 ? '' : 's'}`
                      : 'To all customers'}
                  {sc.by ? ` · ${sc.by}` : ''}
                </Typography>
              </Box>
              {sc.status === 'scheduled' && (
                <Button size="small" color="error" disabled={busy} onClick={() => setCancelId(sc._id)} sx={{ textTransform: 'none', fontWeight: 700, flexShrink: 0 }}>
                  Cancel
                </Button>
              )}
            </Box>
          ))}
          {(data?.scheduled?.recent.length ?? 0) > 0 && (
            <>
              <Typography sx={{ fontSize: 13, fontWeight: 700, mt: 1.5, mb: 0.5, color: '#6B7280' }}>Not sent (last 7 days)</Typography>
              {data?.scheduled?.recent.map((sc) => (
                <Box key={sc._id} sx={{ py: 0.75, borderTop: '1px solid #F3F4F6' }}>
                  <Typography sx={{ fontSize: 13, wordBreak: 'break-word' }}>
                    <b>{sc.title}</b> · {pacificText(sc.sendAt)}
                  </Typography>
                  <Typography sx={{ fontSize: 12, color: sc.status === 'cancelled' ? '#6B7280' : '#B91C1C' }}>
                    {sc.status === 'cancelled' ? 'Cancelled' : sc.status === 'missed' ? 'Missed' : 'Failed'}
                    {sc.error ? `: ${sc.error}` : ''}
                  </Typography>
                </Box>
              ))}
            </>
          )}
        </Paper>
      )}

      <AppUpdateCard call={call} mode={data?.mode} onSent={() => void load()} />

      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, mb: 2.5, borderRadius: 2 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18, mb: 0.5 }}>Sent automatically</Typography>
        <Typography sx={{ color: '#6B7280', fontSize: 14, mb: 1.5 }}>These go out on their own. Counts are the last 7 days. Customers can switch each kind off in the app (order updates, menu alerts, cart reminders).</Typography>
        {AUTOMATIC.map((a, i) => {
          const c = counts.get(a.event);
          return (
            <Box key={a.event} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 1.1, borderTop: i === 0 ? 'none' : '1px solid #F3F4F6' }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{a.label}</Typography>
                <Typography sx={{ color: '#6B7280', fontSize: 13 }}>{a.when}</Typography>
              </Box>
              <Typography sx={{ fontSize: 13, fontWeight: 700, color: c?.sent ? '#166534' : '#9CA3AF', whiteSpace: 'nowrap' }}>{c ? `${c.sent} sent${c.failed ? `, ${c.failed} failed` : ''}` : '0 sent'}</Typography>
            </Box>
          );
        })}
      </Paper>

      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, borderRadius: 2 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 18, mb: 1 }}>App notifications sent</Typography>
        {data?.campaigns.length === 0 && <Typography sx={{ color: '#9CA3AF', fontSize: 14 }}>Nothing sent yet.</Typography>}
        {data?.campaigns.map((c, i) => (
          <Box key={c._id} sx={{ py: 1.1, borderTop: i === 0 ? 'none' : '1px solid #F3F4F6' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 14 }}>{c.title}</Typography>
              <Typography sx={{ fontSize: 12, color: '#6B7280', whiteSpace: 'nowrap' }}>{when(c.sentAt)}</Typography>
            </Box>
            <Typography sx={{ fontSize: 13, color: '#374151' }}>{c.body}</Typography>
            <Typography sx={{ fontSize: 12, color: '#6B7280' }}>
              {c.mode === 'dry' ? 'Test run, nothing sent' : `${c.sent} sent${c.failed ? `, ${c.failed} could not be reached` : ''}`}
              {c.selected ? ` · to ${c.audience} chosen customer${c.audience === 1 ? '' : 's'}` : ''}
              {c.scheduled ? ' · scheduled' : ''}
              {c.by ? ` · ${c.by}` : ''}
            </Typography>
          </Box>
        ))}
      </Paper>

        </>
      )}

      <Dialog open={confirmSend !== false} onClose={() => setConfirmSend(false)} fullWidth maxWidth="xs">
        <DialogTitle>{confirmSend === 'again' ? 'Send another?' : `${timing === 'later' ? 'Schedule' : 'Send'} to ${reach} customer${reach === 1 ? '' : 's'}?`}</DialogTitle>
        <DialogContent>
          {confirmSend === 'again' ? (
            <DialogContentText sx={{ mb: 1.5 }}>{againMessage}</DialogContentText>
          ) : timing === 'later' && scheduledIso ? (
            <DialogContentText sx={{ mb: 1.5 }}>It goes out {pacificText(scheduledIso)} Pacific. You can cancel it under Scheduled until then.</DialogContentText>
          ) : (
            <DialogContentText sx={{ mb: 1.5 }}>This goes to their phones right now and cannot be taken back.</DialogContentText>
          )}
          <Preview title={title} body={body} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmSend(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" color="warning" disabled={busy} onClick={() => send(confirmSend === 'again')} sx={{ textTransform: 'none', fontWeight: 700 }}>
            {timing === 'later' && confirmSend !== 'again' ? (busy ? 'Scheduling…' : 'Schedule') : busy ? 'Sending…' : 'Send now'}
          </Button>
        </DialogActions>
      </Dialog>

      {tab === 'send' && <OpensSection call={call} />}

      <SelectCustomersDialog open={pickerOpen} call={call} chosen={chosen} onChange={setChosen} onClose={() => setPickerOpen(false)} />

      <Dialog open={Boolean(cancelId)} onClose={() => setCancelId('')} fullWidth maxWidth="xs">
        <DialogTitle>Cancel this notification?</DialogTitle>
        <DialogContent>
          <DialogContentText>It will not be sent. The text stays in your saved texts if you saved it.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelId('')} sx={{ textTransform: 'none' }}>Keep it</Button>
          <Button variant="contained" color="error" disabled={busy} onClick={cancelScheduled} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Cancel it
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={testOpen} onClose={() => setTestOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Send a test</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1.5 }}>Sends this text to one customer account&apos;s phones, whatever their settings. Use your own account to see it on your phone.</DialogContentText>
          <TextField autoFocus fullWidth size="small" label="Customer email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} type="email" />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTestOpen(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" color="warning" disabled={busy || !testEmail.includes('@')} onClick={sendTest} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Send test
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={saveOpen} onClose={() => setSaveOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Save this text</DialogTitle>
        <DialogContent>
          <TextField autoFocus fullWidth size="small" label="Name (only you see it)" value={saveName} onChange={(e) => setSaveName(e.target.value)} sx={{ mt: 1 }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSaveOpen(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button variant="contained" color="warning" disabled={busy || !saveName.trim()} onClick={saveNew} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={5000} onClose={() => setNotice('')} message={notice} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
}
