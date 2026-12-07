'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Skeleton,
  Tab,
  ToggleButton,
  ToggleButtonGroup,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconChevronDown, IconChevronUp, IconRefresh, IconSearch, IconTruckDelivery, IconX } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import ItemOrdersDialog from './ItemOrdersDialog';
import { useColumnPreferences } from '@/hooks/useColumnPreferences';
import { useLatestRequest } from '@/hooks/useLatestRequest';
import ColumnVisibilityMenu from '@/components/table/ColumnVisibilityMenu';
import { KITCHEN_DAY_DEFS, arrangeKitchenDays } from '@/utils/kitchenDayLayout';
import { formatPSTDateISO } from '@/utils/timezone';
import { useReloadWhenStale } from '@/hooks/useReloadWhenStale';
import { updatedAtText } from '@/utils/dataFreshness';
import {
  formatDayShort,
  formatRangeLabel,
  getPresetRange,
  spiceLineText,
  deliveryNote,
  filterBlockBySearch,
  splitBiteTheory,
  validateRange,
  type DayRange,
  type KitchenBlock,
  type KitchenCombo,
  type KitchenDay,
  type KitchenItem,
  type WeekPreset,
} from '@/utils/kitchenDashboard';

const PRESETS: Array<{ id: WeekPreset; label: string }> = [
  { id: 'thisWeek', label: 'This week' },
  { id: 'nextWeek', label: 'Next week' },
  { id: 'lastWeek', label: 'Last week' },
  { id: 'weekBeforeLast', label: 'Week before last' },
  { id: 'custom', label: 'Custom dates' },
];

function CountChips({ lines }: { lines: Array<{ label: string; quantity: number }> }) {
  if (lines.length === 0) return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
      {lines.map((line) => (
        <Chip
          key={line.label}
          size="small"
          label={`${line.label} × ${line.quantity}`}
          sx={{ height: 22, fontSize: 12, bgcolor: '#F3F4F6', color: '#374151' }}
        />
      ))}
    </Box>
  );
}

/** Eco containers of an item by size: '♻️ Eco: 16Oz × 3, 12Oz × 2' (just '♻️ Eco × 3' when no sizes are involved). */
export function ecoText(item: Pick<KitchenItem, 'eco' | 'ecoBySize'>): string {
  const lines = item.ecoBySize ?? [];
  if (lines.length === 0 || (lines.length === 1 && lines[0].label === 'No size')) return `♻️ Eco × ${item.eco}`;
  return `♻️ Eco: ${lines.map((l) => `${l.label === 'No size' ? 'no size' : l.label} × ${l.quantity}`).join(', ')}`;
}

/** "Delivered Wed, Oct 14": shown under an item that stays on its kitchen day but goes out on a later day. */
function DeliveryNote({ deliveries, total }: { deliveries: KitchenItem['deliveries']; total: number }) {
  const text = deliveryNote(deliveries, total);
  if (!text) return null;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, color: '#B45309' }}>
      <IconTruckDelivery size={14} style={{ flexShrink: 0 }} />
      <Typography sx={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3, color: 'inherit' }}>{text}</Typography>
    </Box>
  );
}

function ItemRow({ item, onSelect }: { item: KitchenItem; onSelect?: () => void }) {
  return (
    <Box
      {...(onSelect
        ? {
            role: 'button',
            tabIndex: 0,
            'aria-label': `Who ordered ${item.name}`,
            onClick: onSelect,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect();
              }
            },
          }
        : {})}
      sx={{
        cursor: onSelect ? 'pointer' : 'default',
        '&:hover': onSelect ? { backgroundColor: '#F9FAFB' } : {},
        py: 1.25,
        borderBottom: '1px solid #F3F4F6',
        '&:last-of-type': { borderBottom: 'none' },
      }}
    >
      {/* the name on the left, the amount and the number on the right */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1.5 }}>
        <Typography sx={{ fontWeight: 600, fontSize: 15, color: '#111827', lineHeight: 1.3, wordBreak: 'break-word', minWidth: 0 }}>
          {item.name}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 1.25, flexShrink: 0 }}>
          {item.totalText && (
            <Typography sx={{ fontSize: 13, fontWeight: 600, color: '#92400E', whiteSpace: 'nowrap' }}>
              {item.totalText}
            </Typography>
          )}
          <Typography sx={{ fontWeight: 700, fontSize: 22, color: '#111827', lineHeight: 1.1, minWidth: 24, textAlign: 'right' }}>
            {item.quantity}
          </Typography>
        </Box>
      </Box>
      {/* the details run the full width of the card below, so the spice line fits on one line */}
      <Box sx={{ minWidth: 0 }}>
        <CountChips lines={item.portions} />
        {item.spice.length > 0 && <Typography sx={{ fontSize: 12, color: '#6B7280', mt: 0.5 }}>{spiceLineText(item.spice)}</Typography>}
        {item.eco > 0 && <Typography sx={{ fontSize: 12, color: '#6B7280', mt: item.spice.length > 0 ? 0.15 : 0.5 }}>{ecoText(item)}</Typography>}
        {item.totalText && item.unsized > 0 && (
          <Typography sx={{ fontSize: 12, color: '#6B7280', mt: 0.25 }}>
            {item.unsized} without a size, not in the total
          </Typography>
        )}
        {item.inCombos > 0 && (
          <Typography sx={{ fontSize: 12, color: '#6B7280', mt: 0.25 }}>
            includes {item.inCombos} inside combos
          </Typography>
        )}
        <DeliveryNote deliveries={item.deliveries} total={item.quantity} />
      </Box>
    </Box>
  );
}

export type PrepView = 'all' | 'cooked' | 'ready_to_eat';

const PREP_GROUPS: Array<{ key: 'cooked' | 'ready_to_eat' | 'none'; label: string; color: string; bg: string }> = [
  { key: 'cooked', label: 'Cooked', color: '#9A3412', bg: '#FFEDD5' },
  { key: 'ready_to_eat', label: 'Ready to eat', color: '#166534', bg: '#DCFCE7' },
  { key: 'none', label: 'Prep Type N/A', color: '#6B7280', bg: '#F3F4F6' },
];
const prepKey = (prep: 'cooked' | 'ready_to_eat' | null | undefined): 'cooked' | 'ready_to_eat' | 'none' => (prep === 'cooked' ? 'cooked' : prep === 'ready_to_eat' ? 'ready_to_eat' : 'none');

/** The small purple heading over the Bite Theory items of a group (they are listed together, A to Z). */
function BiteTheoryHeading({ count }: { count: number }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 0.5, bgcolor: '#F5F3FF', borderTop: '1px dashed #DDD6FE' }}>
      <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#5B21B6' }}>Bite Theory (BT)</Typography>
      <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#5B21B6' }}>
        {count} {count === 1 ? 'item' : 'items'}
      </Typography>
    </Box>
  );
}

/** The items and the combos to pack of one day or of the whole range, split into Cooked, Ready to eat and Prep Type N/A. Tapping an item or combo traces it to the orders. */
function BlockBody({
  items,
  combos,
  emptyText,
  onSelectItem,
  view = 'all',
}: {
  items: KitchenItem[];
  combos: KitchenCombo[];
  emptyText: string;
  onSelectItem: (name: string) => void;
  view?: PrepView;
}) {
  const sections = PREP_GROUPS.filter((g) => view === 'all' || view === g.key)
    .map((g) => ({ ...g, items: items.filter((i) => prepKey(i.prep) === g.key), combos: combos.filter((c) => prepKey(c.prep) === g.key) }))
    .filter((g) => g.items.length > 0 || g.combos.length > 0);
  if (sections.length === 0) {
    return (
      <Box sx={{ px: 2, py: 0.5 }}>
        <Typography sx={{ color: '#9CA3AF', fontSize: 14, py: 2 }}>{items.length === 0 && combos.length === 0 ? emptyText : 'Nothing of this kind.'}</Typography>
      </Box>
    );
  }
  return (
    <>
      {sections.map((g) => (
        <Box key={g.key}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 0.75, bgcolor: g.bg, borderTop: '1px solid #E5E7EB' }}>
            <Typography sx={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: g.color }}>{g.label}</Typography>
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: g.color }}>
              {g.items.length + g.combos.length} {g.items.length + g.combos.length === 1 ? 'item' : 'items'}
            </Typography>
          </Box>
          <Box sx={{ px: 2, py: 0.5 }}>
            {splitBiteTheory(g.items).other.map((item) => (
              <ItemRow key={item.name} item={item} onSelect={() => onSelectItem(item.name)} />
            ))}
          </Box>
          {splitBiteTheory(g.items).bt.length > 0 && (
            <>
              <BiteTheoryHeading count={splitBiteTheory(g.items).bt.length} />
              <Box sx={{ px: 2, py: 0.5 }}>
                {splitBiteTheory(g.items).bt.map((item) => (
                  <ItemRow key={item.name} item={item} onSelect={() => onSelectItem(item.name)} />
                ))}
              </Box>
            </>
          )}
      {g.combos.length > 0 && (
        <Box sx={{ px: 2, py: 1.25, borderTop: '1px solid #E5E7EB', bgcolor: '#FFFBEB' }}>
          <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#92400E', mb: 0.5 }}>
            Combos to pack
          </Typography>
          {[...splitBiteTheory(g.combos).other, ...splitBiteTheory(g.combos).bt].map((combo, index, all) => (
            <Box key={combo.name} sx={{ py: 0.75 }}>
              {combo.bt && !all[index - 1]?.bt && <Typography sx={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#5B21B6', mb: 0.25 }}>Bite Theory (BT)</Typography>}
              <Box
                role="button"
                tabIndex={0}
                aria-label={`Who ordered ${combo.name}`}
                onClick={() => onSelectItem(combo.name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectItem(combo.name);
                  }
                }}
                sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, cursor: 'pointer', '&:hover': { backgroundColor: '#FEF3C7' } }}
              >
                <Typography sx={{ fontWeight: 600, fontSize: 14, color: '#111827', wordBreak: 'break-word' }}>{combo.name}</Typography>
                <Typography sx={{ fontWeight: 700, fontSize: 18, color: '#111827', flexShrink: 0 }}>{combo.quantity}</Typography>
              </Box>
              {combo.spice.length > 0 && <Typography sx={{ fontSize: 12, color: '#6B7280' }}>{spiceLineText(combo.spice)}</Typography>}
              {combo.eco > 0 && <Typography sx={{ fontSize: 12, color: '#6B7280' }}>♻️ Eco × {combo.eco}</Typography>}
              <DeliveryNote deliveries={combo.deliveries} total={combo.quantity} />
              {combo.parts.length > 0 && (
                <Typography sx={{ fontSize: 12, color: '#6B7280', mt: 0.25 }}>
                  {combo.parts
                    .map((p) => `${p.name}${p.portion ? ` (${p.portion})` : ''} × ${p.quantity}`)
                    .join(' · ')}
                </Typography>
              )}
            </Box>
          ))}
        </Box>
      )}
        </Box>
      ))}
    </>
  );
}

function DayCard({ day, isToday, isPast, expanded, onToggle, onSelectItem, view }: { day: KitchenDay; isToday: boolean; isPast: boolean; expanded: boolean; onToggle: () => void; onSelectItem: (name: string) => void; view: PrepView }) {
  const empty = day.items.length === 0 && day.combos.length === 0;
  return (
    <Paper
      elevation={0}
      sx={{
        border: '1px solid',
        borderColor: isToday ? 'primary.main' : '#E5E7EB',
        borderRadius: 2,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: empty ? '#FAFAFA' : '#fff',
      }}
    >
      <Box
        // a day that has passed folds away so the current days sit near the top; the header is the button that opens it again
        {...(isPast ? { role: 'button', tabIndex: 0, 'aria-expanded': expanded, onClick: onToggle, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } } } : {})}
        sx={{ px: 2, py: 1.5, borderBottom: expanded ? '1px solid #E5E7EB' : 'none', bgcolor: isToday ? 'rgba(93,135,255,0.08)' : '#F9FAFB', cursor: isPast ? 'pointer' : 'default' }}
      >
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}>
          {/* a div, not a paragraph: the Today chip inside it is a div */}
          <Typography component="div" sx={{ fontWeight: 700, fontSize: 17, color: '#111827' }}>
            {day.weekday}
            {isToday && (
              <Chip size="small" color="primary" label="Today" sx={{ ml: 1, height: 20, fontSize: 11 }} />
            )}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#6B7280' }}>
            <Typography sx={{ fontSize: 13, color: '#6B7280' }}>{formatDayShort(day.day)}</Typography>
            {isPast && (expanded ? <IconChevronUp size={18} aria-label="Collapse" /> : <IconChevronDown size={18} aria-label="Expand" />)}
          </Box>
        </Box>
        {!empty && (
          <Typography sx={{ fontSize: 12.5, color: '#6B7280', mt: 0.5 }}>
            {day.totals.units} {day.totals.units === 1 ? 'unit' : 'units'} · {day.totals.orders}{' '}
            {day.totals.orders === 1 ? 'order' : 'orders'}
            {day.totals.ecoContainers > 0 ? ` · ♻️ ${day.totals.ecoContainers} eco` : ''}
          </Typography>
        )}
      </Box>

      {expanded && <BlockBody items={day.items} combos={day.combos} emptyText="Nothing ordered for this day." onSelectItem={onSelectItem} view={view} />}
    </Paper>
  );
}

/** The whole date range added up: every item once, whatever its menu day or delivery day. */
function WeekCard({ block, title, subtitle, onSelectItem, view }: { block: KitchenBlock; title: string; subtitle: string; onSelectItem: (name: string) => void; view: PrepView }) {
  const empty = block.items.length === 0 && block.combos.length === 0;
  return (
    <Paper elevation={0} sx={{ border: '1px solid #E5E7EB', borderRadius: 2, overflow: 'hidden', bgcolor: empty ? '#FAFAFA' : '#fff', maxWidth: 760 }}>
      <Box sx={{ px: 2, py: 1.5, borderBottom: '1px solid #E5E7EB', bgcolor: '#F9FAFB' }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 700, fontSize: 17, color: '#111827' }}>{title}</Typography>
          <Typography sx={{ fontSize: 13, color: '#6B7280' }}>{subtitle}</Typography>
        </Box>
        {!empty && (
          <Typography sx={{ fontSize: 12.5, color: '#6B7280', mt: 0.5 }}>
            {block.totals.units} {block.totals.units === 1 ? 'unit' : 'units'} · {block.totals.orders} {block.totals.orders === 1 ? 'order' : 'orders'}
            {block.totals.ecoContainers > 0 ? ` · ♻️ ${block.totals.ecoContainers} eco` : ''}
          </Typography>
        )}
      </Box>
      <BlockBody items={block.items} combos={block.combos} emptyText="Nothing ordered in these dates." onSelectItem={onSelectItem} view={view} />
    </Paper>
  );
}

export default function KitchenDashboardPage() {
  const { token, loading: authLoading, isAuthenticated } = useAuth();
  const router = useRouter();

  const today = useMemo(() => formatPSTDateISO(new Date()), []);
  const [preset, setPreset] = useState<WeekPreset>('thisWeek');
  const [customDraft, setCustomDraft] = useState<DayRange>({ startDate: '', endDate: '' });
  const [customApplied, setCustomApplied] = useState<DayRange | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);

  const [allDays, setAllDays] = useState<KitchenDay[]>([]);
  const [week, setWeek] = useState<KitchenBlock | null>(null);
  // 'days' = one card per day, 'week' = the whole range added up
  const [tab, setTab] = useState<'days' | 'week'>('days');
  // search by item name (a combo also by the parts chosen in it)
  const [search, setSearch] = useState('');
  // which kind of items to show: all (split into Cooked / Ready to eat / Prep Type N/A), or just one kind
  const [prepView, setPrepView] = useState<PrepView>('all');
  // the item whose orders are shown (day null = every day of the range)
  const [trace, setTrace] = useState<{ item: string; day: string | null } | null>(null);
  // past days start folded; the ones opened by hand are kept here (a search opens every past day that has a match)
  const [openPast, setOpenPast] = useState<Set<string>>(new Set());
  // which weekdays to show and in what order; saved per admin (same mechanism as the table columns)
  const dayLayout = useColumnPreferences('admin_kitchen_days', KITCHEN_DAY_DEFS, 'kitchen-days');
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range: DayRange | null = useMemo(() => {
    if (preset === 'custom') return customApplied;
    return getPresetRange(preset, today);
  }, [preset, customApplied, today]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) router.push('/login');
  }, [authLoading, isAuthenticated, router]);

  const beginRequest = useLatestRequest();

  // `silent`: load again without covering what is on screen (used when coming back to the tab)
  const load = useCallback(async (options: { silent?: boolean } = {}) => {
    if (!token || !range) return;
    // a slow earlier answer (for example the first week) must never replace the newest one
    const request = beginRequest();
    if (!options.silent) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ startDate: range.startDate, endDate: range.endDate });
      const response = await fetch(`/api/admin/kitchen-dashboard?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: request.signal,
      });
      const body = await response.json().catch(() => ({}));
      if (!request.isCurrent()) return;
      if (!response.ok) throw new Error(body?.error || 'Could not load the kitchen dashboard');
      setAllDays(body.data?.days ?? []);
      setWeek(body.data?.week ?? null);
      setLoadedAt(new Date());
    } catch (e) {
      if (!request.isCurrent() || (e instanceof DOMException && e.name === 'AbortError')) return;
      if (!options.silent) {
        setAllDays([]);
        setWeek(null);
      }
      setError(e instanceof Error ? e.message : 'Could not load the kitchen dashboard');
    } finally {
      if (request.isCurrent() && !options.silent) setLoading(false);
    }
  }, [token, range, beginRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  // a page left open while orders came in: load again when the admin comes back to it
  useReloadWhenStale(loadedAt, () => void load({ silent: true }), loadedAt !== null);

  const applyCustom = () => {
    const problem = validateRange(customDraft);
    setCustomError(problem);
    if (!problem) setCustomApplied({ ...customDraft });
  };

  const selectPreset = (next: WeekPreset) => {
    setPreset(next);
    setCustomError(null);
  };

  if (authLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!isAuthenticated) return null;

  const arrangedDays = arrangeKitchenDays(allDays, dayLayout.allColumns.map((c) => c.key), dayLayout.hiddenKeys);
  const searching = search.trim().length > 0;
  // while searching, a day with nothing that matches is left out and the others show only what matches
  const days = searching
    ? arrangedDays.map((d) => filterBlockBySearch(d, search)).filter((d) => d.items.length > 0 || d.combos.length > 0)
    : arrangedDays;
  const weekShown = week && searching ? filterBlockBySearch(week, search) : week;
  const matchCount = tab === 'week' ? (weekShown ? weekShown.items.length + weekShown.combos.length : 0) : days.reduce((n, d) => n + d.items.length + d.combos.length, 0);
  const hiddenDays = allDays.length - days.length;
  const totalUnits = days.reduce((sum, d) => sum + d.totals.units, 0);
  const busyDays = days.filter((d) => d.items.length > 0 || d.combos.length > 0).length;
  const pastDays = days.filter((d) => d.day < today);
  const allPastOpen = pastDays.length > 0 && pastDays.every((d) => openPast.has(d.day));

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5, gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 600, fontSize: 20, color: '#111827' }}>
            Kitchen Dashboard
          </Typography>
          <Typography variant="body2" sx={{ color: '#6B7280', mt: 0.5 }}>
            What to cook on each day, by the menu day each item belongs to. Paid orders only; cancelled and refunded orders are left out.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <ColumnVisibilityMenu
            label="Days"
            description="Tick to show or hide a weekday. Drag a row by its handle to change the order the days appear in. This applies to every week."
            columns={dayLayout.allColumns}
            hiddenKeys={dayLayout.hiddenKeys}
            onToggle={dayLayout.toggleColumn}
            onMove={dayLayout.moveColumn}
            onShowAll={dayLayout.showAll}
            onReset={dayLayout.reset}
            syncStatus={dayLayout.syncStatus}
          />
          <Tooltip title="Refresh">
            <span>
              <IconButton onClick={() => void load()} disabled={loading || !range} aria-label="Refresh">
                <IconRefresh size={20} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      </Box>

      <Paper elevation={0} sx={{ border: '1px solid #E5E7EB', borderRadius: 2, p: 2, mb: 2.5 }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {PRESETS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              clickable
              color={preset === p.id ? 'primary' : 'default'}
              variant={preset === p.id ? 'filled' : 'outlined'}
              onClick={() => selectPreset(p.id)}
              sx={{ fontWeight: 500 }}
            />
          ))}
        </Box>

        {preset === 'custom' && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'flex-start', mt: 2 }}>
            <TextField
              label="From"
              type="date"
              size="small"
              value={customDraft.startDate}
              onChange={(e) => setCustomDraft((d) => ({ ...d, startDate: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              sx={{ minWidth: 160 }}
            />
            <TextField
              label="To"
              type="date"
              size="small"
              value={customDraft.endDate}
              onChange={(e) => setCustomDraft((d) => ({ ...d, endDate: e.target.value }))}
              InputLabelProps={{ shrink: true }}
              sx={{ minWidth: 160 }}
            />
            <Button variant="contained" onClick={applyCustom} sx={{ height: 40 }}>
              Show
            </Button>
            {customError && (
              <Typography sx={{ color: 'error.main', fontSize: 13, width: '100%' }}>{customError}</Typography>
            )}
          </Box>
        )}

        {range && (
          <Typography sx={{ mt: 1.5, fontSize: 13.5, color: '#6B7280' }}>
            {formatRangeLabel(range)}
            {!loading && !error && days.length > 0 ? ` · ${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'} across ${busyDays} ${busyDays === 1 ? 'day' : 'days'}` : ''}
            {!loading && !error && hiddenDays > 0 ? ` · ${hiddenDays} ${hiddenDays === 1 ? 'day' : 'days'} hidden` : ''}
            {!loading && !error && loadedAt ? ` · ${updatedAtText(loadedAt)}` : ''}
          </Typography>
        )}
        {!loading && !error && tab === 'days' && pastDays.length > 0 && !searching && (
          <Button
            size="small"
            onClick={() => setOpenPast(allPastOpen ? new Set() : new Set(pastDays.map((d) => d.day)))}
            sx={{ mt: 0.5, ml: -1, textTransform: 'none', fontWeight: 600 }}
          >
            {allPastOpen ? 'Collapse past days' : `Expand past days (${pastDays.length})`}
          </Button>
        )}
      </Paper>

      {range && (
        <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 1.5, minHeight: 40 }}>
          <Tab value="days" label="By day" sx={{ textTransform: 'none', fontWeight: 600, minHeight: 40 }} />
          <Tab value="week" label={preset === 'custom' ? 'Total for these dates' : 'Week total'} sx={{ textTransform: 'none', fontWeight: 600, minHeight: 40 }} />
        </Tabs>
      )}
      {range && !error && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={prepView}
          onChange={(_, v: PrepView | null) => v && setPrepView(v)}
          aria-label="Kind of items"
          sx={{ mb: 1.5, '& .MuiToggleButton-root': { textTransform: 'none', fontWeight: 700, px: 1.75 }, '& .Mui-selected': { bgcolor: '#E8F1FF !important', color: '#2F6FED' } }}
        >
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="cooked">Cooked</ToggleButton>
          <ToggleButton value="ready_to_eat">Ready to eat</ToggleButton>
        </ToggleButtonGroup>
      )}
      {range && !error && (
        <TextField
          size="small"
          fullWidth
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search items, for example rajma or paneer"
          inputProps={{ 'aria-label': 'Search items' }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <IconSearch size={18} />
              </InputAdornment>
            ),
            endAdornment: searching ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Clear the search" onClick={() => setSearch('')}>
                  <IconX size={16} />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          }}
          sx={{ maxWidth: 520, mb: 1.5, bgcolor: '#fff' }}
        />
      )}
      {range && !loading && !error && (
        <Typography sx={{ fontSize: 13, color: '#6B7280', mb: 1.5 }}>
          {searching ? `${matchCount} ${matchCount === 1 ? 'match' : 'matches'} for “${search.trim()}”. ` : ''}
          Tap an item to see who ordered it.
          {tab === 'week' && hiddenDays > 0 ? ' Days you hide under “By day” are still counted here.' : ''}
        </Typography>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {!range && preset === 'custom' && (
        <Typography sx={{ color: '#6B7280' }}>Pick a start and an end date, then press Show.</Typography>
      )}

      {tab === 'week' && range ? (
        loading ? (
          <Skeleton variant="rounded" height={320} sx={{ maxWidth: 760 }} />
        ) : weekShown && searching && weekShown.items.length === 0 && weekShown.combos.length === 0 ? (
          <Typography sx={{ color: '#6B7280' }}>No item matches “{search.trim()}” in these dates.</Typography>
        ) : weekShown ? (
          <WeekCard
            block={weekShown}
            title={preset === 'custom' ? 'Total for these dates' : 'Week total'}
            subtitle={formatRangeLabel(range)}
            onSelectItem={(name) => setTrace({ item: name, day: null })}
            view={prepView}
          />
        ) : null
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }, gap: 2, alignItems: 'start' }}>
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="rounded" height={220} />)
            : days.map((day) => {
                const isPast = day.day < today;
                return (
                  <DayCard
                    key={day.day}
                    day={day}
                    isToday={day.day === today}
                    isPast={isPast}
                    expanded={!isPast || searching || openPast.has(day.day)}
                    onToggle={() => setOpenPast((prev) => { const next = new Set(prev); if (next.has(day.day)) next.delete(day.day); else next.add(day.day); return next; })}
                    onSelectItem={(name) => setTrace({ item: name, day: day.day })}
                    view={prepView}
                  />
                );
              })}
          {!loading && searching && days.length === 0 && (
            <Typography sx={{ color: '#6B7280', gridColumn: '1 / -1' }}>No item matches “{search.trim()}” on these days.</Typography>
          )}
        </Box>
      )}

      <ItemOrdersDialog
        open={trace !== null}
        onClose={() => setTrace(null)}
        token={token}
        range={range}
        item={trace?.item ?? null}
        day={trace?.day ?? null}
        rangeLabel={range ? formatRangeLabel(range) : ''}
      />
    </Box>
  );
}
