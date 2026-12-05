'use client';

import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { IconMail, IconPhone, IconTrash, IconX } from '@tabler/icons-react';
import { answerText as readAnswer, formatPhone, type CateringAnswer } from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import { CATERING_API } from './shared';
import AgreedItems from './AgreedItems';
import type { DefaultItem } from './DefaultItemPicker';

const received = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' });

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2 }}>
      <Typography sx={{ fontWeight: 800, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#8A6420', mb: 1.25 }}>{title}</Typography>
      {children}
    </Paper>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '170px minmax(0,1fr)' }, columnGap: 2, rowGap: 0.25, py: 0.75, borderBottom: '1px dashed #EEE', '&:last-of-type': { borderBottom: 'none' } }}>
      <Typography sx={{ fontSize: 13, color: '#6B7280' }}>{label}</Typography>
      <Box sx={{ fontSize: 15, fontWeight: 600, color: '#111827', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{children}</Box>
    </Box>
  );
}

const answerText = (a: CateringAnswer) => readAnswer(a);

/**
 * One catering request: what the customer filled in (read-only: contact, event details incl. time and delivery or pickup, menu picks),
 * then the team's agreed items with prices and a total, and Create offline order. Delete removes it (spam, a test).
 */
export default function RequestDialog({
  request,
  token,
  onClose,
  onDeleted,
  onSaved,
  onToast,
  defaultItem,
}: {
  request: CateringRequestView;
  token: string | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
  onSaved: (r: CateringRequestView) => void;
  onToast: (text: string) => void;
  defaultItem: DefaultItem | null;
}) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('sm'));
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const remove = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${CATERING_API}/requests/${request.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete');
      onDeleted(request.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
      setConfirmDelete(false);
    }
  };

  const { contact } = request;
  // the Delivery or pickup choice reads as an event detail, not a menu pick
  const details = request.answers.filter((a) => (a.type !== 'choice' || a.role === 'service') && answerText(a));
  const picks = request.answers.filter((a) => a.type === 'choice' && a.role !== 'service' && Array.isArray(a.value) && a.value.length > 0);
  const pickCount = picks.reduce((n, a) => n + (a.value as string[]).length, 0);

  return (
    <>
      <Dialog open onClose={onClose} fullScreen={phone} fullWidth maxWidth="md">
        <DialogTitle sx={{ pr: 6, pb: 1 }}>
          <Typography component="span" sx={{ display: 'block', fontWeight: 800, fontSize: 19, overflowWrap: 'anywhere' }}>{contact.name || 'Catering request'}</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
            <Typography component="span" sx={{ fontSize: 13, color: '#6B7280' }}>
              {request.requestNo} · {received(request.createdAt)}
            </Typography>
            {request.teamEmail?.error && (
              <Tooltip title={request.teamEmail.error}>
                <Chip size="small" color="warning" label="Team email failed" />
              </Tooltip>
            )}
          </Box>
          <IconButton aria-label="Close" onClick={onClose} sx={{ position: 'absolute', right: 8, top: 8 }}>
            <IconX size={20} />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, bgcolor: '#FAFAF9', p: { xs: 1.5, sm: 2.5 } }}>
          <Section title="Contact">
            {contact.name && <Row label="Name">{contact.name}</Row>}
            {contact.phone && <Row label="Phone">{formatPhone(contact.phone)}</Row>}
            {contact.email && <Row label="Email">{contact.email}</Row>}
            <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
              {contact.phone && <Button size="small" variant="outlined" startIcon={<IconPhone size={15} />} href={`tel:+1${contact.phone}`}>Call</Button>}
              {contact.email && <Button size="small" variant="outlined" startIcon={<IconMail size={15} />} href={`mailto:${contact.email}`}>Email</Button>}
            </Box>
          </Section>

          {details.length > 0 && (
            <Section title="Event">
              {details.map((a) => (
                <Row key={a.questionId} label={a.label}>{answerText(a)}</Row>
              ))}
            </Section>
          )}

          <Section title={`Menu picks${pickCount ? ` (${pickCount})` : ''}`}>
            {picks.length === 0 ? (
              <Typography sx={{ fontSize: 14, color: '#6B7280' }}>No menu items picked.</Typography>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                {picks.map((a) => (
                  <Box key={a.questionId}>
                    <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>{a.label}</Typography>
                    <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                      {(a.value as string[]).map((v) => (
                        <Typography component="li" key={v} sx={{ fontSize: 14.5, lineHeight: 1.6, color: '#111827' }}>{v}</Typography>
                      ))}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </Section>

          <AgreedItems key={request.updatedAt} request={request} token={token} onSaved={onSaved} onToast={onToast} defaultItem={defaultItem} />

          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: { xs: 1.5, sm: 3 }, py: 1.5, justifyContent: 'space-between' }}>
          <Button color="error" startIcon={<IconTrash size={16} />} onClick={() => setConfirmDelete(true)}>Delete</Button>
          <Button onClick={onClose}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this request?</DialogTitle>
        <DialogContent>
          <Typography>{request.requestNo} from {contact.name || 'this customer'} is removed for good.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
          <Button color="error" variant="contained" onClick={remove}>Delete</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
