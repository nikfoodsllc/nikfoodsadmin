'use client';

import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, IconButton, ToggleButton, ToggleButtonGroup, CircularProgress, FormControl, InputLabel, MenuItem, Paper, Select, TextField, Tooltip, Typography } from '@mui/material';
import { IconCheck, IconPencil } from '@tabler/icons-react';
import { count, EmptyNote, money2, rangeText, Section, SimpleTable } from './ui';
import DriverRatesDialog from './DriverRatesDialog';
import DriverDayEditDialog, { type EditTarget } from './DriverDayEditDialog';
import { LineChart, MUTED, SERIES } from './charts';
import { DRIVER_PAY, formatMinutes, shortDay, type DriverRates } from '@/utils/businessDashboard';
import { pacificToday } from '@/utils/abandonedCheckouts';
import { driverPeriodRange, type DriverPeriod, driverLabel, filterPayRows, markKey, payTrend, summarizePayRows, type PaidMark, type PayFilters, type PayMetric, type PaySummary } from '@/utils/driverPayStatus';

const METRICS: Array<{ id: PayMetric; label: string; format: (v: number) => string }> = [
  { id: 'costPerDelivery', label: 'Cost per delivery', format: (v) => money2(v) },
  { id: 'payPerDay', label: 'Pay per day', format: (v) => money2(v) },
  { id: 'deliveriesPerDay', label: 'Deliveries per day', format: (v) => String(Math.round(v * 10) / 10) },
];

interface DriversAnswer {
  available: boolean;
  error?: string;
  from?: string;
  to?: string;
  shortened?: boolean;
  paidMarks?: PaidMark[];
  rates?: { current: DriverRates; inRange: DriverRates[]; upcoming: DriverRates[] };
  routes?: Array<{ date: string; driverName: string; driverSerial: string; plannedMinutes: number; deliveries: number; paidMinutes: number; total: number; hourlyRate: number; perDelivery: number; overridden?: EditTarget['overridden'] }>;
}

function DriverCard({ d, highlight, onPick, picked }: { d: PaySummary; highlight?: boolean; onPick?: () => void; picked?: boolean }) {
  return (
    <Paper
      variant="outlined"
      onClick={onPick}
      sx={{ p: 2, borderRadius: 2, minWidth: 0, bgcolor: highlight ? '#faf9f6' : undefined, cursor: onPick ? 'pointer' : undefined, borderColor: picked ? 'primary.main' : undefined }}
    >
      <Typography sx={{ fontWeight: 700 }}>{d.driver}</Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {count(d.days)} {highlight ? 'driver days' : d.days === 1 ? 'day' : 'days'} · {d.deliveriesPerDay} deliveries a day
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mt: 1.5 }}>
        <Box>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Cost per delivery</Typography>
          <Typography sx={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{money2(d.costPerDelivery)}</Typography>
        </Box>
        <Box>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>Pay per day</Typography>
          <Typography sx={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{money2(d.payPerDay)}</Typography>
        </Box>
      </Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>
        Total {money2(d.pay)} for {count(d.deliveries)} deliveries
      </Typography>
      <Typography variant="caption" sx={{ display: 'block', mt: 0.25, fontWeight: 600, color: d.unpaid > 0 ? '#B45309' : '#15803D' }}>
        {d.unpaid > 0 ? `Unpaid ${money2(d.unpaid)} · ${count(d.unpaidDays)} ${d.unpaidDays === 1 ? 'day' : 'days'}` : 'All paid'}
      </Typography>
    </Paper>
  );
}

const PERIODS: Array<{ id: DriverPeriod; label: string }> = [
  { id: 'thisWeek', label: 'This week' },
  { id: 'lastWeek', label: 'Last week' },
  { id: 'last4Weeks', label: 'Last 4 weeks' },
];

export default function DriversTab({ token }: { token: string }) {
  // its own period, in Monday-Sunday weeks: this week unless changed here
  const today = pacificToday();
  const [period, setPeriod] = useState<DriverPeriod | 'custom'>('thisWeek');
  const [range, setRange] = useState(() => driverPeriodRange('thisWeek', today));
  const [draft, setDraft] = useState(range);
  const [filters, setFilters] = useState<PayFilters>({ driver: '', date: '', status: 'all' });
  const [paid, setPaid] = useState<Map<string, PaidMark>>(new Map());
  const [saving, setSaving] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [saveError, setSaveError] = useState('');
  const [data, setData] = useState<DriversAnswer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/admin/business-dashboard/drivers?from=${range.from}&to=${range.to}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || 'Could not load the routes');
        setData(body.data);
        setPaid(new Map(((body.data?.paidMarks ?? []) as PaidMark[]).map((m) => [markKey(m.date, m.driver), m])));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load the routes');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, range.from, range.to, reload]);

  // today's and planned rates, read on their own so they show even when OptimoRoute cannot be reached
  const [rates, setRates] = useState<{ current: DriverRates; upcoming: DriverRates[] } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/business-dashboard/driver-rates', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (body?.data) setRates({ current: body.data.current, upcoming: body.data.upcoming });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [token, reload]);

  const allRows = useMemo(() => data?.routes ?? [], [data]);
  const paidSet = useMemo(() => new Set(paid.keys()), [paid]);
  const rows = useMemo(() => filterPayRows(allRows, filters, paidSet), [allRows, filters, paidSet]);
  const summary = useMemo(() => summarizePayRows(rows, paidSet), [rows, paidSet]);
  const driverNames = useMemo(() => [...new Set(allRows.map(driverLabel))].sort(), [allRows]);
  const days = useMemo(() => [...new Set(allRows.map((r) => r.date))].sort().reverse(), [allRows]);
  const [metric, setMetric] = useState<PayMetric>('costPerDelivery');
  const metricDef = METRICS.find((m) => m.id === metric)!;
  const trend = useMemo(() => payTrend(rows), [rows]);
  // a driver keeps the same color whatever the filters (color follows the driver, not the rank)
  const colorOf = (name: string) => SERIES[Math.max(0, driverNames.indexOf(name)) % SERIES.length];
  const filtered = filters.driver !== '' || filters.date !== '' || filters.status !== 'all';
  const rangeError = !draft.from || !draft.to ? 'Pick both dates' : draft.from > draft.to ? 'From must be on or before To' : '';

  // ticked driver days that are still on screen (a filter change drops the hidden ones)
  const visibleRows = useMemo(() => rows.slice(0, showAll || filtered ? undefined : 10), [rows, showAll, filtered]);
  const shownKeys = useMemo(() => visibleRows.map((r) => markKey(r.date, driverLabel(r))), [visibleRows]);
  const picked = useMemo(() => shownKeys.filter((k) => selected.has(k)), [shownKeys, selected]);
  const toggleSelect = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const bulkMark = async (nowPaid: boolean) => {
    if (picked.length === 0) return;
    setBulkBusy(true);
    setSaveError('');
    try {
      const items = picked.map((k) => ({ date: k.slice(0, 10), driver: k.slice(11) }));
      const res = await fetch('/api/admin/business-dashboard/driver-paid', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ items, paid: nowPaid }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not save');
      setPaid((prev) => {
        const next = new Map(prev);
        if (nowPaid) ((body.data?.marks ?? []) as PaidMark[]).forEach((m) => next.set(markKey(m.date, m.driver), m));
        else picked.forEach((k) => next.delete(k));
        return next;
      });
      setSelected(new Set());
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBulkBusy(false);
    }
  };

  const togglePaid = async (date: string, driver: string) => {
    const key = markKey(date, driver);
    const nowPaid = !paid.has(key);
    setSaving(key);
    setSaveError('');
    try {
      const res = await fetch('/api/admin/business-dashboard/driver-paid', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ date, driver, paid: nowPaid }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not save');
      setPaid((prev) => {
        const next = new Map(prev);
        if (nowPaid) next.set(key, body.data?.mark ?? { date, driver });
        else next.delete(key);
        return next;
      });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(null);
    }
  };

  const current = rates?.current ?? data?.rates?.current;
  const rule = current
    ? `Pay = (planned route time + ${DRIVER_PAY.bufferMinutes} mins, to the nearest ${DRIVER_PAY.roundToMinutes} min: 0-7 down, 8-14 up) × ${money2(current.hourlyRate)}/hour, + ${money2(current.perDelivery)} per delivery`
    : `Pay = (planned route time + ${DRIVER_PAY.bufferMinutes} mins, to the nearest ${DRIVER_PAY.roundToMinutes} min: 0-7 down, 8-14 up) × hourly rate, + an amount per delivery`;
  const next = (rates?.upcoming ?? data?.rates?.upcoming)?.[0];
  // the period has days at more than one rate: say so, each day uses its own
  const mixed = (data?.rates?.inRange.length ?? 0) > 1;

  return (
    <Section
      title="Driver pay"
      subtitle={
        <>
          {rule}
          {next && (
            <Box component="span" sx={{ display: 'block', color: '#9a5b00' }}>
              From {shortDay(next.from)}: {money2(next.hourlyRate)}/hour + {money2(next.perDelivery)} per delivery
            </Box>
          )}
        </>
      }
      action={
        <Button size="small" variant="outlined" onClick={() => setRatesOpen(true)} sx={{ flexShrink: 0 }}>
          Change rates
        </Button>
      }
    >
      <DriverRatesDialog token={token} open={ratesOpen} onClose={() => setRatesOpen(false)} onSaved={() => setReload((n) => n + 1)} />
      <DriverDayEditDialog token={token} target={editing} onClose={() => setEditing(null)} onSaved={() => setReload((n) => n + 1)} />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'flex-start', mb: 2 }}>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', width: '100%' }}>
          {PERIODS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              onClick={() => {
                const r = driverPeriodRange(p.id, today);
                setPeriod(p.id);
                setDraft(r);
                setRange(r);
                setFilters((f) => ({ ...f, date: '' }));
              }}
              color={period === p.id ? 'primary' : 'default'}
              variant={period === p.id ? 'filled' : 'outlined'}
              sx={{ fontWeight: period === p.id ? 600 : 500 }}
            />
          ))}
          <Typography variant="caption" sx={{ color: 'text.secondary', alignSelf: 'center' }}>Weeks run Monday to Sunday</Typography>
        </Box>
        <TextField size="small" type="date" label="From" value={draft.from} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} InputLabelProps={{ shrink: true }} sx={{ width: { xs: 'calc(50% - 4px)', sm: 160 } }} />
        <TextField size="small" type="date" label="To" value={draft.to} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} InputLabelProps={{ shrink: true }} sx={{ width: { xs: 'calc(50% - 4px)', sm: 160 } }} />
        <Button variant="outlined" disabled={!!rangeError || (draft.from === range.from && draft.to === range.to)} onClick={() => { setRange(draft); setPeriod('custom'); setFilters((f) => ({ ...f, date: '' })); }} sx={{ height: 40 }}>
          Show
        </Button>
        <Box sx={{ flexBasis: '100%', height: 0 }} />
        <FormControl size="small" sx={{ minWidth: 150, flex: { xs: '1 1 45%', sm: '0 0 auto' } }}>
          <InputLabel id="dp-driver">Driver</InputLabel>
          <Select labelId="dp-driver" label="Driver" value={filters.driver} onChange={(e) => setFilters((f) => ({ ...f, driver: String(e.target.value) }))}>
            <MenuItem value="">All drivers</MenuItem>
            {driverNames.map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>)}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 150, flex: { xs: '1 1 45%', sm: '0 0 auto' } }}>
          <InputLabel id="dp-day">Date</InputLabel>
          <Select labelId="dp-day" label="Date" value={filters.date} onChange={(e) => setFilters((f) => ({ ...f, date: String(e.target.value) }))}>
            <MenuItem value="">All dates</MenuItem>
            {days.map((d) => <MenuItem key={d} value={d}>{shortDay(d)}</MenuItem>)}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 130, flex: { xs: '1 1 45%', sm: '0 0 auto' } }}>
          <InputLabel id="dp-status">Status</InputLabel>
          <Select labelId="dp-status" label="Status" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as PayFilters['status'] }))}>
            <MenuItem value="all">Paid and unpaid</MenuItem>
            <MenuItem value="unpaid">Unpaid</MenuItem>
            <MenuItem value="paid">Paid</MenuItem>
          </Select>
        </FormControl>
        {filtered && (
          <Button size="small" onClick={() => setFilters({ driver: '', date: '', status: 'all' })} sx={{ height: 40, textTransform: 'none' }}>
            Clear filters
          </Button>
        )}
        {rangeError && <Typography variant="body2" color="error" sx={{ width: '100%' }}>{rangeError}</Typography>}
      </Box>
      {saveError && <Alert severity="error" onClose={() => setSaveError('')} sx={{ mb: 2 }}>{saveError}</Alert>}
      {mixed && data?.rates && (
        <Alert severity="info" sx={{ mb: 2 }}>
          The rates changed during this period, so each day is paid at the rates of that day:{' '}
          {data.rates.inRange
            .map((r, i, list) => `${money2(r.hourlyRate)}/hour + ${money2(r.perDelivery)} ${i === 0 ? `before ${shortDay(list[1].from)}` : `from ${shortDay(r.from)}`}`)
            .join(' · ')}
        </Alert>
      )}
      {loading && !data ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress size={28} /></Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : data && !data.available ? (
        <Alert severity="warning">{data.error}</Alert>
      ) : data && (data.routes ?? []).length === 0 ? (
        <EmptyNote>No planned routes in this period.</EmptyNote>
      ) : data ? (
        <Box sx={{ opacity: loading ? 0.5 : 1 }}>
          {data.shortened && data.from && data.to && (
            <Alert severity="info" sx={{ mb: 2 }}>Driver pay covers the latest 120 days of the period: {rangeText({ from: data.from, to: data.to })}.</Alert>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(240px, 1fr))' }, gap: 2, mb: 3 }}>
            {summary.drivers.map((d) => (
              <DriverCard key={d.driver} d={d} picked={filters.driver === d.driver} onPick={() => setFilters((f) => ({ ...f, driver: f.driver === d.driver ? '' : d.driver }))} />
            ))}
            {summary.drivers.length > 1 && <DriverCard d={summary.all} highlight />}
          </Box>
          {rows.length > 0 && (
            <Box sx={{ mb: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1.5 }}>
                <Typography sx={{ fontWeight: 600, fontSize: 14 }}>Averages</Typography>
                <ToggleButtonGroup size="small" exclusive value={metric} onChange={(_, v) => v && setMetric(v)} sx={{ flexWrap: 'wrap' }}>
                  {METRICS.map((m) => (
                    <ToggleButton key={m.id} value={m.id} sx={{ textTransform: 'none', py: 0.25, px: 1.25 }}>{m.label}</ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>{metricDef.label}, each delivery day</Typography>
              <LineChart
                height={260}
                fromZero={false}
                points={trend.points}
                format={metricDef.format}
                series={[
                  ...trend.drivers.map((name) => ({ name, color: colorOf(name), values: trend.values(metric, name) })),
                  ...(trend.drivers.length > 1 ? [{ name: 'All drivers', color: MUTED, dashed: true, values: trend.values(metric, 'All drivers') }] : []),
                ]}
              />
            </Box>
          )}
          <Typography sx={{ fontWeight: 600, fontSize: 14, mb: 1 }}>Each route</Typography>
          {rows.length === 0 && <EmptyNote>No routes match these filters.</EmptyNote>}
          {rows.length > 0 && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
              <Button size="small" onClick={() => setSelected(picked.length === shownKeys.length ? new Set() : new Set(shownKeys))} sx={{ textTransform: 'none' }}>
                {picked.length === shownKeys.length ? 'Clear selection' : `Select all shown (${shownKeys.length})`}
              </Button>
              {picked.length > 0 && (
                <>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>{picked.length} selected</Typography>
                  <Button size="small" variant="contained" disabled={bulkBusy} onClick={() => bulkMark(true)} sx={{ textTransform: 'none', bgcolor: '#15803D', '&:hover': { bgcolor: '#166534' } }}>
                    Mark paid
                  </Button>
                  <Button size="small" variant="outlined" disabled={bulkBusy} onClick={() => bulkMark(false)} sx={{ textTransform: 'none' }}>
                    Mark unpaid
                  </Button>
                </>
              )}
            </Box>
          )}
          <SimpleTable
            head={['', 'Day', 'Driver', 'Time', 'Stops', 'Pay', 'Status']}
            align={['left', 'left', 'left', 'right', 'right', 'right', 'right']}
            phoneHide={[3]}
            rows={visibleRows.map((r) => [
              <Checkbox
                key="c"
                size="small"
                checked={selected.has(markKey(r.date, driverLabel(r)))}
                onChange={() => toggleSelect(markKey(r.date, driverLabel(r)))}
                inputProps={{ 'aria-label': `Select ${driverLabel(r)} ${shortDay(r.date)}` }}
                sx={{ p: 0.25, ml: -0.5 }}
              />,
              shortDay(r.date),
              <Box key="d" sx={{ whiteSpace: 'normal' }}>{r.driverName || `Driver ${r.driverSerial}`}</Box>,
              <Box key="t" sx={{ lineHeight: 1.3, minWidth: 54 }}>
                {formatMinutes(r.paidMinutes)}
                <Box component="span" sx={{ display: 'block', fontSize: 11, color: 'text.secondary', whiteSpace: 'normal' }}>planned {formatMinutes(r.plannedMinutes)}</Box>
              </Box>,
              count(r.deliveries),
              <Box key="p" sx={{ lineHeight: 1.3, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5 }}>
                <Box>
                {r.overridden && (
                  <Tooltip
                    title={`Edited${r.overridden.by ? ` by ${r.overridden.by}` : ''}. From OptimoRoute: ${formatMinutes(r.overridden.paidMinutes)}, ${r.overridden.deliveries} deliveries, ${money2(r.overridden.total)}${r.overridden.note ? `. Note: ${r.overridden.note}` : ''}`}
                  >
                    <Box component="span" sx={{ display: 'block', fontSize: 10, fontWeight: 700, color: '#7C3AED', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Edited</Box>
                  </Tooltip>
                )}
                <strong>{money2(r.total)}</strong>
                <Box component="span" sx={{ display: 'block', fontSize: 11, color: 'text.secondary' }}>{money2(r.deliveries > 0 ? r.total / r.deliveries : 0)}/stop</Box>
                </Box>
                <IconButton
                  size="small"
                  aria-label={`Edit ${driverLabel(r)} ${shortDay(r.date)}`}
                  onClick={() => setEditing({ date: r.date, driver: driverLabel(r), paidMinutes: r.paidMinutes, deliveries: r.deliveries, total: r.total, hourlyRate: r.hourlyRate, perDelivery: r.perDelivery, overridden: r.overridden })}
                  sx={{ color: 'text.secondary', p: 0.5 }}
                >
                  <IconPencil size={15} />
                </IconButton>
              </Box>,
              (() => {
                const driver = driverLabel(r);
                const key = markKey(r.date, driver);
                const mark = paid.get(key);
                const chip = (
                  <Chip
                    key="s"
                    size="small"
                    icon={mark ? <IconCheck size={14} /> : undefined}
                    label={mark ? 'Paid' : 'Unpaid'}
                    onClick={() => togglePaid(r.date, driver)}
                    disabled={saving === key}
                    aria-label={`${driver} ${shortDay(r.date)}: ${mark ? 'paid, mark unpaid' : 'unpaid, mark paid'}`}
                    sx={{ fontWeight: 600, bgcolor: mark ? '#DCFCE7' : '#FEF3C7', color: mark ? '#166534' : '#92400E', '& .MuiChip-icon': { color: 'inherit' } }}
                  />
                );
                return mark?.paidAt ? (
                  <Tooltip key="s" title={`Marked paid ${new Date(mark.paidAt).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${mark.paidBy ? ` by ${mark.paidBy}` : ''}`}>
                    {chip}
                  </Tooltip>
                ) : chip;
              })(),
            ])}
          />
          {!filtered && rows.length > 10 && (
            <Button size="small" onClick={() => setShowAll((v) => !v)} sx={{ mt: 1 }}>
              {showAll ? 'Show the latest 10' : `Show all ${rows.length} routes`}
            </Button>
          )}
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>
            Uses the time OptimoRoute planned for each route, not the time the driver actually took. Drivers are grouped by their name in OptimoRoute.
          </Typography>
        </Box>
      ) : null}
    </Section>
  );
}
