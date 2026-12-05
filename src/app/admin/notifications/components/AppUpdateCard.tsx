'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Paper, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { IconClock, IconDeviceMobileUp, IconSend } from '@tabler/icons-react';
import { addDays, pacificLocalToIso, pacificText, pacificToday } from '@/utils/communication';

type Call = (path: string, method?: string, payload?: unknown) => Promise<{ ok: boolean; status: number; json: Record<string, any> }>; // eslint-disable-line @typescript-eslint/no-explicit-any

interface UpdateInfo {
  latestVersion: string;
  phones: number;
  customers: number;
  allPhones: number;
  title: string;
  body: string;
  /** the same for the Android app (Google Play); missing on an older server */
  android?: Omit<UpdateInfo, 'android'>;
}

type Store = 'ios' | 'android';
const STORE_NAME: Record<Store, string> = { ios: 'the App Store', android: 'Google Play' };

/**
 * "App update": the admin says which app version is the newest on the App Store (iPhone) or Google Play (Android); each app has its
 * own version and its own notification. Phones on an older version get
 * (1) an "Update available" bar inside the app (versions that have it), and (2) this notification when the admin presses Send.
 * Tapping the notification opens the App Store (versions that have it). Older versions just open the app.
 * Schedule: the notice waits in the Scheduled list and goes out at the chosen time (Pacific) to the phones still on an older version
 * then; when everyone has updated by that time, nothing is sent.
 */
export default function AppUpdateCard({ call, mode, onSent }: { call: Call; mode?: string; onSent?: () => void }) {
  const [store, setStore] = useState<Store>('ios');
  const [all, setAll] = useState<UpdateInfo | null>(null);
  const info: Omit<UpdateInfo, 'android'> | null = store === 'android' ? all?.android ?? null : all;
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ severity: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<false | 'first' | 'again'>(false);
  const [againText, setAgainText] = useState('');
  const [timing, setTiming] = useState<'now' | 'later'>('now');
  const [local, setLocal] = useState('');
  const scheduledIso = timing === 'later' ? pacificLocalToIso(local) : null;
  const timeOk = timing === 'now' || Boolean(scheduledIso && Date.parse(scheduledIso) > Date.now() + 2 * 60_000);

  const load = useCallback(async () => {
    const r = await call('app-update');
    if (r.ok) setAll(r.json.data as UpdateInfo);
  }, [call]);

  // the boxes show the chosen app's saved version and standard text
  useEffect(() => {
    setVersion(info?.latestVersion ?? '');
    setTitle(info?.title ?? '');
    setBody(info?.body ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, all]);

  useEffect(() => {
    void load();
  }, [load]);

  const saved = info?.latestVersion ?? '';
  const versionChanged = version.trim() !== saved;

  const save = async () => {
    setBusy(true);
    const r = await call('app-update', 'PUT', { latestVersion: version, platform: store });
    setBusy(false);
    if (r.ok) {
      setMessage({ severity: 'success', text: version.trim() ? `Saved. Phones on an older version than ${version.trim()} now see "Update available".` : 'Cleared. The app no longer shows "Update available".' });
      void load();
    } else setMessage({ severity: 'error', text: r.json.error || 'Could not save' });
  };

  const schedule = async () => {
    setBusy(true);
    const r = await call('scheduled', 'POST', { kind: 'update', platform: store, title, body, sendAt: scheduledIso });
    setBusy(false);
    setConfirm(false);
    if (r.ok) {
      setMessage({ severity: 'success', text: `Scheduled for ${pacificText(scheduledIso ?? '')} Pacific. It goes to the ${store === 'android' ? 'Android' : 'iPhone'} phones still on an older version then. See Scheduled above to cancel it.` });
      setLocal('');
      setTiming('now');
      onSent?.();
    } else setMessage({ severity: 'error', text: r.json.error || 'Could not schedule' });
  };

  const send = async (again: boolean) => {
    if (timing === 'later' && !again) return schedule();
    setBusy(true);
    const r = await call('app-update', 'POST', { title, body, platform: store, ...(again ? { confirmAgain: true } : {}) });
    setBusy(false);
    setConfirm(false);
    if (r.ok) {
      const d = r.json.data as { mode: string; phones: number; sent: number; failed: number };
      setMessage({ severity: 'success', text: d.mode === 'dry' ? `Test run: it would go to ${d.phones} phone${d.phones === 1 ? '' : 's'}. Nothing was sent.` : `Sent to ${d.sent} phone${d.sent === 1 ? '' : 's'}${d.failed ? ` (${d.failed} failed)` : ''}.` });
      void load();
      onSent?.();
    } else if (r.json.code === 'recent') {
      setAgainText(r.json.error);
      setConfirm('again');
    } else setMessage({ severity: 'error', text: r.json.error || 'Could not send' });
  };

  const older = info?.phones ?? 0;
  const textOk = title.trim().length > 0 && body.trim().length > 0 && title.length <= 40 && body.length <= 150;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 }, mb: 2.5, borderRadius: 2 }}>
      <Typography sx={{ fontWeight: 800, fontSize: 18, display: 'flex', alignItems: 'center', gap: 1 }}>
        <IconDeviceMobileUp size={20} /> App update
      </Typography>
      <Typography sx={{ color: '#6B7280', fontSize: 14, mb: 1.5 }}>
        Type the newest app version that is on {STORE_NAME[store]}. Phones on an older version get an &quot;Update available&quot; bar in the app, and you can also send them a notification that opens {STORE_NAME[store]}. Customers on very old iPhone versions (before this feature) only see the notification, and tapping it opens the app.
      </Typography>

      <ToggleButtonGroup exclusive size="small" value={store} onChange={(_, v: Store | null) => v && setStore(v)} sx={{ mb: 1.5, '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 2 } }} aria-label="Which app">
        <ToggleButton value="ios">iPhone app</ToggleButton>
        <ToggleButton value="android" disabled={!all?.android}>Android app</ToggleButton>
      </ToggleButtonGroup>

      {message && <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 1.5 }}>{message.text}</Alert>}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'flex-start', mb: 1 }}>
        <TextField label={`Newest version on ${STORE_NAME[store]}`} placeholder="1.0.3" value={version} onChange={(e) => setVersion(e.target.value)} size="small" sx={{ width: { xs: '100%', sm: 260 } }} helperText="For example 1.0.3. Leave empty to turn it off." />
        <Button variant="outlined" color="warning" disabled={busy || !versionChanged} onClick={save} sx={{ textTransform: 'none', fontWeight: 700, height: 40 }}>
          Save
        </Button>
        {busy && <CircularProgress size={20} sx={{ mt: 1 }} />}
      </Box>

      {saved ? (
        <Typography sx={{ fontSize: 14, mb: 1.5 }}>
          <b>{older}</b> {store === 'android' ? 'Android' : 'iPhone'} phone{older === 1 ? '' : 's'} ({info?.customers ?? 0} customer{info?.customers === 1 ? '' : 's'}) {older === 1 ? 'is' : 'are'} on a version older than {saved}, of {info?.allPhones ?? 0} customer{info?.allPhones === 1 ? '' : 's'} with the app.
        </Typography>
      ) : (
        <Typography sx={{ fontSize: 14, color: '#6B7280', mb: 1.5 }}>No version saved yet.</Typography>
      )}

      <TextField fullWidth label="Title" value={title} onChange={(e) => setTitle(e.target.value)} size="small" sx={{ mb: 1.5 }} error={title.length > 40} helperText={`${title.length}/40`} />
      <TextField fullWidth multiline minRows={2} label="Message" value={body} onChange={(e) => setBody(e.target.value)} size="small" error={body.length > 150} helperText={`${body.length}/150`} />

      <Typography sx={{ fontSize: 13, fontWeight: 700, mt: 2, mb: 0.75 }}>When</Typography>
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
        aria-label="When to send the update notification"
      >
        <ToggleButton value="now" sx={{ textTransform: 'none', fontWeight: 700, gap: 0.75 }}>
          <IconSend size={17} /> Send now
        </ToggleButton>
        <ToggleButton value="later" sx={{ textTransform: 'none', fontWeight: 700, gap: 0.75 }}>
          <IconClock size={17} /> Schedule
        </ToggleButton>
      </ToggleButtonGroup>
      {timing === 'later' && (
        <Box sx={{ mb: 1 }}>
          <TextField label="Send at (Pacific time)" type="datetime-local" size="small" value={local} onChange={(e) => setLocal(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: '100%', maxWidth: 260 }} />
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mt: 1 }}>
            {[['Tomorrow 9 AM', '09:00'], ['Tomorrow 12 PM', '12:00'], ['Tomorrow 5 PM', '17:00']].map(([label, time]) => (
              <Chip key={time} label={label} size="small" variant="outlined" onClick={() => setLocal(`${addDays(pacificToday(), 1)}T${time}`)} sx={{ fontWeight: 600 }} />
            ))}
          </Box>
          {local && !timeOk && <Typography sx={{ color: '#B91C1C', fontSize: 13, mt: 0.75 }}>Pick a time at least 2 minutes from now.</Typography>}
          {scheduledIso && timeOk && (
            <Typography sx={{ color: '#6B7280', fontSize: 13, mt: 0.75 }}>
              Goes out {pacificText(scheduledIso)} Pacific to the phones still on a version older than {saved || 'the saved one'} at that time.
            </Typography>
          )}
        </Box>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
        <Button variant="contained" color="warning" startIcon={timing === 'later' ? <IconClock size={18} /> : undefined} disabled={!textOk || busy || older === 0 || !saved || versionChanged || mode === 'off' || !timeOk} onClick={() => setConfirm('first')} sx={{ textTransform: 'none', fontWeight: 700 }}>
          {timing === 'later' ? 'Schedule' : 'Send'} to {older} phone{older === 1 ? '' : 's'} on an older version
        </Button>
      </Box>
      {versionChanged && saved !== '' && <Typography sx={{ color: '#92400E', fontSize: 13, mt: 1 }}>Save the new version first, then send.</Typography>}
      {saved && older === 0 && <Typography sx={{ color: '#6B7280', fontSize: 13, mt: 1 }}>Every phone with the app is already on {saved} or newer.</Typography>}

      <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(false)}>
        <DialogTitle>{confirm === 'again' ? 'Send again?' : timing === 'later' ? 'Schedule this notification?' : 'Send this notification?'}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirm === 'again'
              ? againText
              : timing === 'later'
                ? `It goes out ${pacificText(scheduledIso ?? '')} Pacific to the ${store === 'android' ? 'Android' : 'iPhone'} phones still on a version older than ${saved} then (${older} right now). "${title}": ${body}`
                : `It goes to ${older} ${store === 'android' ? 'Android' : 'iPhone'} phone${older === 1 ? '' : 's'} on a version older than ${saved}. "${title}": ${body}`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)} disabled={busy} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button onClick={() => void send(confirm === 'again')} color="warning" variant="contained" disabled={busy} sx={{ textTransform: 'none', fontWeight: 700 }}>
            {confirm === 'again' ? 'Send anyway' : timing === 'later' ? 'Schedule' : 'Send'}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
