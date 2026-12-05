'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from '@tabler/icons-react';
import { CATERING_QUESTION_TYPES, LIMITS, contactRulesOf, pickHint, type CateringContactRules, type CateringForm, type CateringQuestionType, type CateringRole } from '@/utils/catering';
import { CATERING_API, DARK } from './shared';

/** a question while it is being edited: options are one per line */
interface QuestionDraft {
  key: number;
  id?: string;
  type: CateringQuestionType;
  label: string;
  help: string;
  required: boolean;
  optionsText: string;
  maxPicks: string;
  role?: CateringRole;
}

const TYPE_LABEL: Record<CateringQuestionType, string> = {
  date: 'Date (calendar)',
  time: 'Time (shown next to a date just above it)',
  text: 'Short answer',
  address: 'Address (Google lookup)',
  paragraph: 'Long answer',
  choice: 'Menu choices',
};

let keySeq = 1;
const toDrafts = (form: CateringForm): QuestionDraft[] =>
  form.questions.map((q) => ({
    key: keySeq++,
    id: q.id,
    type: q.type,
    label: q.label,
    help: q.help ?? '',
    required: q.required,
    optionsText: (q.options ?? []).join('\n'),
    maxPicks: q.maxPicks ? String(q.maxPicks) : '',
    role: q.role,
  }));

const toForm = (title: string, intro: string, contact: CateringContactRules, drafts: QuestionDraft[]) => ({
  title,
  intro,
  contact,
  questions: drafts.map((d) => ({
    ...(d.id ? { id: d.id } : {}),
    type: d.type,
    label: d.label,
    help: d.help,
    required: d.required,
    ...(d.role ? { role: d.role } : {}),
    ...(d.type === 'choice' ? { options: d.optionsText.split('\n').map((o) => o.trim()).filter(Boolean), maxPicks: d.maxPicks ? Number(d.maxPicks) : null } : {}),
  })),
});

const ROLE_NOTE: Record<CateringRole, string> = {
  eventDate: 'Shown as the event date in the Requests list and used as the delivery date in Create offline order.',
  eventTime: 'Shown with the event date in the Requests list.',
  service: 'Shown in the Requests list (Delivery, Pickup or Undecided).',
  guests: 'Shown as the guest count in the Requests list.',
  location: 'Shown as the location in the Requests list and used as the address in Create offline order.',
};

/**
 * Catering > Form: what the customer page asks. Every question (and name, phone, email) has a Required switch.
 * Menu choices are free text, one per line: they are not the website's food items.
 */
export default function FormEditor({ token, onSaved }: { token: string | null; onSaved: () => void }) {
  const [loaded, setLoaded] = useState<{ form: CateringForm; isDefault: boolean; defaultForm: CateringForm } | null>(null);
  const [title, setTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [contact, setContact] = useState<CateringContactRules>({ name: true, phone: true, email: true });
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<QuestionDraft | null>(null);
  const [baseline, setBaseline] = useState('');

  const fill = (form: CateringForm) => {
    const drafts = toDrafts(form);
    const rules = contactRulesOf(form);
    setTitle(form.title);
    setIntro(form.intro);
    setContact(rules);
    setQuestions(drafts);
    setBaseline(JSON.stringify(toForm(form.title, form.intro, rules, drafts)));
  };

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${CATERING_API}/form`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load');
      setLoaded(json.data);
      fill(json.data.form);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const payload = toForm(title, intro, contact, questions);
  const dirty = JSON.stringify(payload) !== baseline;

  const save = async () => {
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${CATERING_API}/form`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ form: payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      setLoaded((l) => (l ? { ...l, form: json.data.form, isDefault: false } : l));
      fill(json.data.form);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const setQ = (key: number, patch: Partial<QuestionDraft>) => setQuestions((list) => list.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  const move = (index: number, by: number) =>
    setQuestions((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });

  if (!loaded) return error ? <Alert severity="error">{error}</Alert> : <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>;

  const contactSwitch = (key: keyof CateringContactRules, label: string) => {
    const lastWay = key !== 'name' && contact[key] && !contact[key === 'phone' ? 'email' : 'phone'];
    return (
      <Tooltip title={lastWay ? 'Phone or email must stay required, so the team can reach the customer' : ''}>
        <FormControlLabel
          control={<Switch checked={contact[key]} disabled={lastWay} onChange={(e) => setContact({ ...contact, [key]: e.target.checked })} />}
          label={<Typography sx={{ fontSize: 14 }}>{label} required</Typography>}
        />
      </Tooltip>
    );
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, pb: 10 }}>
      {loaded.isDefault && <Alert severity="info">This is the starting form (copied from the Google Form). Saving it makes it yours.</Alert>}

      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography sx={{ fontWeight: 800 }}>Page</Typography>
        <TextField size="small" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} inputProps={{ maxLength: LIMITS.title }} />
        <TextField size="small" label="Intro" multiline minRows={3} value={intro} onChange={(e) => setIntro(e.target.value)} inputProps={{ maxLength: LIMITS.intro }} helperText="An empty line starts a new paragraph. The first paragraph is shown in gold when there are several." />
      </Paper>

      <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2 }}>
        <Typography sx={{ fontWeight: 800 }}>Customer details</Typography>
        <Typography sx={{ fontSize: 13, color: '#6B7280', mb: 1 }}>Name, phone and email boxes are always on the page. Choose which ones must be filled.</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
          {contactSwitch('name', 'Name')}
          {contactSwitch('phone', 'Phone')}
          {contactSwitch('email', 'Email')}
        </Box>
      </Paper>

      <Typography sx={{ fontWeight: 800, mt: 1 }}>Questions ({questions.length})</Typography>
      {questions.map((q, index) => (
        <Paper key={q.key} variant="outlined" sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 2, borderLeft: q.required ? '4px solid #C0392B' : '4px solid #E5E7EB' }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
            <Typography sx={{ fontWeight: 800, color: '#9CA3AF', pt: 1, minWidth: 22 }}>{index + 1}</Typography>
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0,1fr) 190px' }, gap: 1.25 }}>
                <TextField size="small" label="Question" value={q.label} onChange={(e) => setQ(q.key, { label: e.target.value })} inputProps={{ maxLength: LIMITS.label }} error={!q.label.trim()} />
                <TextField
                  select
                  size="small"
                  label="Type"
                  value={q.type}
                  onChange={(e) => {
                    const type = e.target.value as CateringQuestionType;
                    const keepRole =
                      q.role &&
                      ((q.role === 'eventDate' && type === 'date') ||
                        (q.role === 'eventTime' && type === 'time') ||
                        (q.role === 'service' && type === 'choice') ||
                        ((q.role === 'guests' || q.role === 'location') && type !== 'choice' && type !== 'date' && type !== 'time'));
                    setQ(q.key, { type, role: keepRole ? q.role : undefined });
                  }}
                >
                  {CATERING_QUESTION_TYPES.map((t) => <MenuItem key={t} value={t}>{TYPE_LABEL[t]}</MenuItem>)}
                </TextField>
              </Box>
              <TextField size="small" label="Small note under the question (optional)" value={q.help} onChange={(e) => setQ(q.key, { help: e.target.value })} inputProps={{ maxLength: LIMITS.help }} />
              {q.type === 'choice' && (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0,1fr) 150px' }, gap: 1.25, alignItems: 'start' }}>
                  <TextField
                    size="small"
                    label="Choices, one per line"
                    multiline
                    minRows={3}
                    maxRows={14}
                    value={q.optionsText}
                    onChange={(e) => setQ(q.key, { optionsText: e.target.value })}
                    helperText={`${q.optionsText.split('\n').filter((o) => o.trim()).length} choices`}
                    error={!q.optionsText.trim()}
                  />
                  <TextField
                    size="small"
                    label="Pick limit"
                    placeholder="Any"
                    value={q.maxPicks}
                    onChange={(e) => setQ(q.key, { maxPicks: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                    inputProps={{ inputMode: 'numeric' }}
                    helperText={pickHint({ type: 'choice', maxPicks: Number(q.maxPicks) || null }) || 'Empty = any number'}
                  />
                </Box>
              )}
              {q.role && <Typography sx={{ fontSize: 12.5, color: '#6B7280' }}>{ROLE_NOTE[q.role]}</Typography>}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                <FormControlLabel
                  control={<Switch checked={q.required} onChange={(e) => setQ(q.key, { required: e.target.checked })} color="error" />}
                  label={<Typography sx={{ fontSize: 14, fontWeight: 600 }}>{q.required ? 'Required' : 'Optional'}</Typography>}
                />
                <Box>
                  <IconButton aria-label="Move up" size="small" disabled={index === 0} onClick={() => move(index, -1)}><IconArrowUp size={18} /></IconButton>
                  <IconButton aria-label="Move down" size="small" disabled={index === questions.length - 1} onClick={() => move(index, 1)}><IconArrowDown size={18} /></IconButton>
                  <IconButton aria-label={`Delete ${q.label || 'question'}`} size="small" onClick={() => setRemoving(q)}><IconTrash size={18} /></IconButton>
                </Box>
              </Box>
            </Box>
          </Box>
        </Paper>
      ))}

      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="outlined" startIcon={<IconPlus size={16} />} onClick={() => setQuestions((list) => [...list, { key: keySeq++, type: 'choice', label: '', help: '', required: false, optionsText: '', maxPicks: '' }])}>Add menu section</Button>
        <Button variant="outlined" startIcon={<IconPlus size={16} />} onClick={() => setQuestions((list) => [...list, { key: keySeq++, type: 'text', label: '', help: '', required: false, optionsText: '', maxPicks: '' }])}>Add question</Button>
      </Box>

      {/* save bar stays on screen while scrolling the long form */}
      <Paper elevation={6} sx={{ position: 'sticky', bottom: 12, p: 1.25, borderRadius: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', zIndex: 2 }}>
        <Typography sx={{ fontSize: 13.5, color: error ? '#B91C1C' : '#6B7280', flex: '1 1 200px' }}>
          {error || (dirty ? 'Unsaved changes. Old requests keep the questions they were sent with.' : 'All changes saved.')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button disabled={!dirty || saving} onClick={() => { setError(''); fill(loaded.form); }}>Undo changes</Button>
          <Button variant="contained" disabled={!dirty || saving} onClick={save} sx={DARK}>{saving ? 'Saving…' : 'Save form'}</Button>
        </Box>
      </Paper>

      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this question?</DialogTitle>
        <DialogContent><Typography>“{removing?.label || 'Untitled'}” leaves the customer page after you save. Requests already sent keep their answer.</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)}>Keep</Button>
          <Button color="error" variant="contained" onClick={() => { setQuestions((list) => list.filter((x) => x.key !== removing?.key)); setRemoving(null); }}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
