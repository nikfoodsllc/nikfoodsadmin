'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Drawer, IconButton, Tab, Tabs, Typography, useMediaQuery, type Theme } from '@mui/material';
import { IconAlertTriangle, IconShoppingCart, IconX } from '@tabler/icons-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  addLine,
  estimateUnitPrice,
  lineSignature,
  lineTags,
  missingForCreate,
  needsOptions,
  orderLinePayload,
  paidMethodValue,
  removeOne,
  replaceLine,
  setLineQuantity,
  type CartLine,
  type CatalogPayload,
  type CustomerForm,
  type MenuItem,
  type OrderListRow,
  type PaidChoice,
  type PossibleDuplicate,
  TIP_OTHER,
  tipFields,
  tipProblem,
} from '@/utils/createOrder';
import { followedUpMessage } from '@/utils/offlineFollowUp';
import { formatMoney, splitCateringAddress } from '@/utils/catering';
import type { CateringRequestView } from '@/lib/server/catering';
import CustomerSection, { EMPTY_ADDRESS, type FoundCustomer } from './CustomerSection';
import MenuPicker, { dayChipLabel } from './MenuPicker';
import ItemOptionsDialog from './ItemOptionsDialog';
import OrderSummary, { type PaymentChoice, type PreviewData } from './OrderSummary';
import OrderResult, { type CreatedOrder } from './OrderResult';
import RecentOrders from './RecentOrders';
import OrderDrafts from './OrderDrafts';
import { useOrderDraft } from './useOrderDraft';
import { parseOrderDraft, type OrderDraftContent } from '@/utils/createOrderDraft';

/** An order as the customer site lays it out for this form (Edit, and 'make an offline order' from a failed order) */
interface FormOrder {
  customer: CustomerForm;
  address: typeof EMPTY_ADDRESS;
  lines: Array<CartLine & { unitPriceEdited?: number }>;
  tipPercentage: number;
  tipAmount?: number;
  waivePlatformFee: boolean;
  countBeforePayment?: boolean;
  discount: number;
  payKind: 'link' | 'zelle';
}

async function callApi(token: string, path: string, init?: RequestInit) {
  const res = await fetch(`/api/admin/create-order/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && body.success !== false, status: res.status, body };
}

export default function CreateOrderPage() {
  const { token, loading: authLoading, isAuthenticated } = useAuth();
  const router = useRouter();

  const [menu, setMenu] = useState<CatalogPayload | null>(null);
  // wide screens show the order next to the items; on a phone or narrow window it opens from a bar at the bottom
  const wide = useMediaQuery((theme: Theme) => theme.breakpoints.up('lg'));
  const [drawerOpen, setDrawerOpen] = useState(false);
  // the entry form and the list of orders (other customers' details) live on separate tabs so entering an order shows nothing else
  const [tab, setTab] = useState<'create' | 'drafts' | 'orders'>('create');
  const [menuError, setMenuError] = useState('');
  const [date, setDate] = useState('');

  const [customer, setCustomer] = useState<CustomerForm>({ name: '', email: '', phone: '' });
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [existing, setExisting] = useState<FoundCustomer | null>(null);
  const [applyCredit, setApplyCredit] = useState(false);

  const [lines, setLines] = useState<CartLine[]>([]);
  const [optionsItem, setOptionsItem] = useState<MenuItem | null>(null);
  // a line of the order being changed (size, spice, eco, combo parts, note, quantity)
  const [editLine, setEditLine] = useState<CartLine | null>(null);
  const editItem = editLine && menu ? menu.items[editLine.foodItemId] ?? null : null;

  const [tip, setTip] = useState(0);
  // dollars typed when the tip choice is "Other amount"
  const [tipOther, setTipOther] = useState('');
  // orders the same customer already has on the same dates (red flag before creating)
  const [duplicates, setDuplicates] = useState<PossibleDuplicate[] | null>(null);
  const [waiveFee, setWaiveFee] = useState(false);
  // an order waiting for payment that already counts in the reports and goes to OptimoRoute
  const [countNow, setCountNow] = useState(false);
  // the Platform Fee only covers Stripe's fee, so a Zelle order starts with it waived; once the admin touches the box, their choice stays
  const feeTouched = useRef(false);
  const changeWaiveFee = (value: boolean) => {
    feeTouched.current = true;
    setWaiveFee(value);
  };
  const changePayment = (next: PaymentChoice) => {
    setPayment(next);
    // a quote always starts with the fee waived (the admin can untick it afterwards)
    if (next === 'quote') {
      feeTouched.current = false;
      setWaiveFee(true);
    } else if (!feeTouched.current) setWaiveFee(next === 'zelle');
  };
  // dollars off, as typed
  const [discount, setDiscount] = useState('');
  const discountValue = Math.max(0, Math.round((Number(discount) || 0) * 100) / 100);
  const [payment, setPayment] = useState<PaymentChoice>('link');
  const [paidChoice, setPaidChoice] = useState<PaidChoice>('Cash');
  const [paidTyped, setPaidTyped] = useState('');
  const [note, setNote] = useState('');

  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const previewSeq = useRef(0);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // a refused order gets a message that cannot be missed (on a phone the summary with the red text sits in a drawer that has closed)
  const [errorOpen, setErrorOpen] = useState(false);
  const [result, setResult] = useState<CreatedOrder | null>(null);
  // one id for this order form: the site refuses a second request with it, so a double tap or a retry cannot create the order twice
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const submittingRef = useRef(false);
  const [listVersion, setListVersion] = useState(0);
  // editing an order that was sent: its number (creating replaces it) and any problem loading it
  const [editing, setEditing] = useState<string | null>(null);

  // the order being entered saves itself as a draft (shared with the other admins)
  const [draftsVersion, setDraftsVersion] = useState(0);
  const [draftCount, setDraftCount] = useState(0);
  const bumpDrafts = useCallback(() => setDraftsVersion((v) => v + 1), []);
  const draftContent: OrderDraftContent = {
    date, customer, address, lines, tip, tipOther, discount, waiveFee, countNow, payment, paidChoice, paidTyped, note,
  };
  const orderDraft = useOrderDraft(token ?? null, draftContent, !editing && !result, bumpDrafts);
  const [draftNotice, setDraftNotice] = useState('');
  // store credit can be taken off a NEW payment-link order of a customer who has a balance (not when editing, which replaces an order)
  const creditBalance = existing && !editing ? existing.storeCreditBalance ?? 0 : 0;
  // a different customer starts without the credit ticked
  const existingId = existing?.id;
  useEffect(() => setApplyCredit(false), [existingId]);
  const [editError, setEditError] = useState('');
  const [listRows, setListRows] = useState<OrderListRow[]>([]);
  // started from an abandoned checkout (?fromCheckout=pi_...): who it is for, and a note about anything that could not be added
  const [fromCheckout, setFromCheckout] = useState<{ name: string; skipped: number; noCart: boolean; email: string } | null>(null);
  const fromCheckoutDone = useRef(false);
  // started from a catering request (?fromCatering=<id>): customer, address and day are filled in; the admin picks the item and
  // its price; the order is linked back to the request once created
  const [fromCatering, setFromCatering] = useState<{ id: string; requestNo: string; name: string; total: number; unpriced: number; noDate: boolean; defaultName: string } | null>(null);
  const fromCateringDone = useRef(false);
  // started from a failed or unpaid website order (?fromOrder=ORD-...): which one, and whether an offline order was already made from it
  const [fromOrder, setFromOrder] = useState<{ id: string; name: string; followUp?: { orderId: string; at: string } } | null>(null);
  const fromOrderDone = useRef(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) router.push('/login');
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      const r = await callApi(token, 'catalog');
      if (cancelled) return;
      if (!r.ok) {
        setMenuError(r.body?.error || 'Could not load the menu from the customer site');
        return;
      }
      const data = r.body.data as CatalogPayload;
      setMenu(data);
      // start on today (Pacific); any other date can be picked afterwards
      setDate((d) => d || data.today);
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token || !menu || fromCheckoutDone.current) return;
    const id = new URLSearchParams(window.location.search).get('fromCheckout');
    if (!id) return;
    fromCheckoutDone.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    void (async () => {
      const res = await fetch(`/api/admin/abandoned-checkouts/${encodeURIComponent(id)}/order-draft`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.success) {
        setEditError(body?.error || 'Could not open that checkout');
        return;
      }
      const draft = body.data as { customer: CustomerForm; lines: Array<Omit<CartLine, 'key' | 'name' | 'unitPrice' | 'tags'>>; noCart: boolean };
      let next: CartLine[] = [];
      let skipped = 0;
      for (const l of draft.lines) {
        const item = menu.items[l.foodItemId];
        if (!item) {
          skipped += 1;
          continue;
        }
        const pick = { selectedPortion: l.selectedPortion, selectedSpiceLevel: l.selectedSpiceLevel, isEcoFriendlyContainer: l.isEcoFriendlyContainer, comboSelections: l.comboSelections };
        next = addLine(next, { ...l, name: item.name, unitPrice: estimateUnitPrice(item, pick), tags: lineTags(item, pick) });
      }
      setCustomer(draft.customer);
      setLines(next);
      if (next[0]) setDate(next[0].date);
      setFromCheckout({ name: draft.customer.name || draft.customer.email, skipped, noCart: draft.noCart, email: draft.customer.email });
    })();
  }, [token, menu]);

  useEffect(() => {
    if (!token || !menu || fromCateringDone.current) return;
    const id = new URLSearchParams(window.location.search).get('fromCatering');
    if (!id) return;
    fromCateringDone.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    void (async () => {
      const res = await fetch(`/api/admin/catering/requests/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.data) {
        setEditError(body?.error || 'Could not open that catering request');
        return;
      }
      const r = body.data as CateringRequestView;
      setCustomer({ name: r.contact.name, email: r.contact.email, phone: r.contact.phone });
      const where = r.answers.find((a) => a.role === 'location');
      const parts = splitCateringAddress(typeof where?.value === 'string' ? where.value : '');
      setAddress({ ...EMPTY_ADDRESS, street_address: parts.street, city: parts.city, postal_code: parts.zip });
      const day = /^\d{4}-\d{2}-\d{2}$/.test(r.eventDate) ? r.eventDate : menu.today;
      setDate(day);
      // the default catering item (Catering > Form), once, priced at the agreed total when there is one
      let defaultName = '';
      const settings = await fetch('/api/admin/catering/settings', { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.json()).catch(() => null);
      const chosen = settings?.data?.defaultItem as { id: string; name: string; price?: number } | null | undefined;
      if (chosen) {
        // the item may be hidden from the website and in no category, so it is not in the menu list: add it for this order
        // (the customer site only needs the item to exist)
        const item = menu.items[chosen.id] ?? ({ _id: chosen.id, name: chosen.name, price: Number(chosen.price ?? 0) } as (typeof menu.items)[string]);
        if (!menu.items[chosen.id]) setMenu((m) => (m ? { ...m, items: { ...m.items, [chosen.id]: item } } : m));
        const price = r.total > 0 ? Math.round(r.total * 100) / 100 : undefined;
        setLines(addLine([], { date: day, foodItemId: item._id, quantity: 1, notes: `Catering ${r.requestNo}`, name: item.name, unitPrice: price ?? item.price, ...(price !== undefined ? { unitPriceEdited: price } : {}), tags: lineTags(item, {}) }));
        defaultName = item.name;
      }
      setFromCatering({ id: r.id, requestNo: r.requestNo, name: r.contact.name || r.contact.email, total: r.total, unpriced: r.unpriced, noDate: !r.eventDate, defaultName });
    })();
  }, [token, menu]);

  const orderLines = useCallback(
    () => lines.map(orderLinePayload),
    [lines]
  );

  // price the order on the customer site (debounced); it needs at least one item and the zip code
  const zipOk = /^\d{5}(-\d{4})?$/.test(address.postal_code.trim());
  useEffect(() => {
    if (!token || lines.length === 0 || !zipOk) {
      setPreview(null);
      setPreviewError('');
      setPreviewLoading(false);
      return;
    }
    const seq = ++previewSeq.current;
    setPreviewLoading(true);
    const timer = setTimeout(async () => {
      const r = await callApi(token, 'preview', {
        method: 'POST',
        body: JSON.stringify({ lines: orderLines(), address: { ...address, street_address: address.street_address || 'x' }, ...tipFields(tip, tipOther), waivePlatformFee: waiveFee, discount: discountValue }),
      });
      if (seq !== previewSeq.current) return;
      setPreviewLoading(false);
      if (r.ok) {
        setPreview(r.body.data);
        setPreviewError('');
      } else {
        setPreview(null);
        setPreviewError(r.body?.error || 'Could not price the order');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [token, lines, zipOk, address, tip, tipOther, waiveFee, discountValue, orderLines]);

  const counts = useMemo(() => lines.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.date]: (acc[l.date] ?? 0) + l.quantity }), {}), [lines]);
  const tipMissing = tipProblem(tip, tipOther);
  const missing = [...missingForCreate(customer, address, lines.length), ...(tipMissing ? [tipMissing] : [])];

  // the day the item being chosen goes on (an item picked from the whole menu goes on its own menu day)
  const [optionsDate, setOptionsDate] = useState('');
  const choose = (item: MenuItem, forDate: string = date) => {
    // the picker follows the item, so the order and the picker show the same day
    if (forDate && forDate !== date) setDate(forDate);
    if (needsOptions(item)) {
      setOptionsDate(forDate);
      setOptionsItem(item);
      return;
    }
    setLines((cur) => addLine(cur, { date: forDate, foodItemId: item._id, quantity: 1, name: item.name, unitPrice: estimateUnitPrice(item, {}), tags: lineTags(item, {}) }));
  };
  const takeOne = (item: MenuItem, forDate: string = date) => setLines((cur) => removeOne(cur, forDate, item._id));

  const submit = async (confirmDuplicate = false) => {
    if (!token || submittingRef.current) return;
    submittingRef.current = true;
    setConfirmOpen(false);
    setSubmitting(true);
    setSubmitError('');
    const body = {
      customer,
      address,
      lines: orderLines(),
      ...tipFields(tip, tipOther),
      waivePlatformFee: waiveFee,
      discount: discountValue,
      ...(countNow && (payment === 'link' || payment === 'zelle') ? { countBeforePayment: true } : {}),
      ...(payment === 'link' && applyCredit && creditBalance > 0 ? { applyStoreCredit: true } : {}),
      payment: payment === 'link' ? { mode: 'link' } : payment === 'zelle' ? { mode: 'zelle' } : payment === 'quote' ? { mode: 'quote' } : { mode: 'offline', method: paidMethodValue(paidChoice, paidTyped), note },
      requestId,
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
      ...(editing ? { replacesOrderId: editing } : {}),
      ...(fromOrder && !editing ? { fromOrderId: fromOrder.id } : {}),
      // a catering order stays off OptimoRoute and the kitchen, packing and delivery reports
      ...(fromCatering && !editing ? { cateringRequestId: fromCatering.id } : {}),
    };
    const r = await callApi(token, 'create', { method: 'POST', body: JSON.stringify(body) });
    setSubmitting(false);
    submittingRef.current = false;
    if (r.ok) {
      setResult(r.body.data);
      setListVersion((v) => v + 1);
      orderDraft.finish();
      // a catering request remembers the order made from it
      if (fromCatering && !editing && r.body.data?.orderId) {
        void fetch(`/api/admin/catering/requests/${encodeURIComponent(fromCatering.id)}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: r.body.data.orderId }),
        }).catch(() => undefined);
      }
    }
    else if (r.status === 409 && r.body?.code === 'POSSIBLE_DUPLICATE' && Array.isArray(r.body.duplicates)) {
      // red flag: nothing was saved; the admin decides
      setDuplicates(r.body.duplicates as PossibleDuplicate[]);
    }
    else {
      setSubmitError(r.body?.error || 'The order could not be created');
      setErrorOpen(true);
    }
  };

  // carry on with a saved draft: the form is filled from it and keeps saving into it
  const openDraft = async (id: string) => {
    if (!token) return;
    setEditError('');
    const res = await fetch(`/api/admin/create-order-drafts/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const r = { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
    if (!r.ok) {
      setEditError(r.status === 404 ? 'That draft was deleted.' : 'Could not open that draft');
      bumpDrafts();
      return;
    }
    const c = parseOrderDraft(r.body.data.content);
    reset();
    setCustomer(c.customer);
    setAddress(c.address);
    setLines(c.lines);
    setDate(c.date || c.lines[0]?.date || '');
    setTip(c.tip);
    setTipOther(c.tipOther);
    setDiscount(c.discount);
    setWaiveFee(c.waiveFee);
    feeTouched.current = true;
    setCountNow(c.countNow);
    setPayment(c.payment);
    setPaidChoice(c.paidChoice);
    setPaidTyped(c.paidTyped);
    setNote(c.note);
    orderDraft.adopt(id, r.body.data.updatedAt);
    setDraftNotice(r.body.data.updatedBy ? `Draft opened (last saved by ${r.body.data.updatedBy}). Check the items and prices, then press Create.` : 'Draft opened. Check the items and prices, then press Create.');
    setTab('create');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const newOrder = () => {
    reset();
    orderDraft.forget();
    setDraftNotice('');
    setTab('create');
  };

  const reset = () => {
    setFromCatering(null);
    setRequestId(crypto.randomUUID());
    setResult(null);
    setCustomer({ name: '', email: '', phone: '' });
    setAddress(EMPTY_ADDRESS);
    setExisting(null);
    setApplyCredit(false);
    setLines([]);
    setTip(0);
    setTipOther('');
    setWaiveFee(false);
    setCountNow(false);
    feeTouched.current = false;
    setDiscount('');
    setPayment('link');
    setPaidChoice('Cash');
    setPaidTyped('');
    setNote('');
    setPreview(null);
    setSubmitError('');
    setEditing(null);
    setFromOrder(null);
    setEditError('');
  };

  // fills the whole form from an order laid out by the customer site (used by Edit and by 'make an offline order' for a failed order)
  const loadIntoForm = (o: FormOrder) => {
    setTab('create');
    setResult(null);
    setRequestId(crypto.randomUUID());
    setCustomer(o.customer);
    setAddress(o.address);
    setExisting(null);
    setLines(
      o.lines.map((l: CartLine) => {
        const { name, unitPrice, tags, unitPriceEdited, ...rest } = l as CartLine & { unitPriceEdited?: number };
        const pick = { ...rest, ...(unitPriceEdited !== undefined ? { unitPriceEdited } : {}) };
        return { ...pick, name, unitPrice, tags, key: lineSignature(pick) };
      })
    );
    if (typeof o.tipAmount === 'number') {
      setTip(TIP_OTHER);
      setTipOther(String(o.tipAmount));
    } else {
      setTip(o.tipPercentage);
      setTipOther('');
    }
    setWaiveFee(o.waivePlatformFee);
    setCountNow(o.countBeforePayment === true);
    feeTouched.current = true; // an order being changed keeps the fee choice it was saved with
    setDiscount(o.discount > 0 ? String(o.discount) : '');
    setPayment(o.payKind === 'zelle' ? 'zelle' : 'link');
    setNote('');
    setSubmitError('');
    setDate((d) => o.lines[0]?.date || d);
  };

  // Make an offline order from a failed or unpaid website order: same items, address and customer, to be sent as a pay link
  const startFromOrder = async (orderId: string) => {
    if (!token) return;
    setEditError('');
    const r = await callApi(token, `rebuild/${encodeURIComponent(orderId)}`);
    if (!r.ok) {
      setEditError(r.body?.error || 'Could not open that order');
      return;
    }
    const o = r.body.data;
    loadIntoForm(o);
    setEditing(null);
    setFromOrder({ id: orderId, name: o.customer.name || o.customer.email, ...(o.fromOrder?.followUp ? { followUp: o.fromOrder.followUp } : {}) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!token || fromOrderDone.current) return;
    const id = new URLSearchParams(window.location.search).get('fromOrder');
    if (!id) return;
    fromOrderDone.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    void startFromOrder(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Edit: load a sent, unpaid order into the form; pressing Create makes the new version and cancels the old one
  const startEdit = async (orderId: string) => {
    if (!token) return;
    setEditError('');
    const r = await callApi(token, `orders/${encodeURIComponent(orderId)}`);
    if (!r.ok) {
      setEditError(r.body?.error || 'Could not open that order for editing');
      return;
    }
    loadIntoForm(r.body.data);
    setFromOrder(null);
    setEditing(orderId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (authLoading || !isAuthenticated || !token) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>;
  }

  const summary = (
    <OrderSummary
      lines={lines}
      onQuantity={(key, q) => setLines((cur) => setLineQuantity(cur, key, q))}
      onEdit={(line) => menu?.items[line.foodItemId] && setEditLine(line)}
      preview={preview}
      previewLoading={previewLoading}
      previewError={previewError}
      tip={tip}
      onTip={setTip}
      tipOther={tipOther}
      onTipOther={setTipOther}
      waiveFee={waiveFee}
      onWaiveFee={changeWaiveFee}
      countNow={countNow}
      onCountNow={setCountNow}
      discount={discount}
      onDiscount={setDiscount}
      payment={payment}
      onPayment={changePayment}
      creditBalance={creditBalance}
      applyCredit={applyCredit && creditBalance > 0}
      onApplyCredit={setApplyCredit}
      paidChoice={paidChoice}
      onPaidChoice={setPaidChoice}
      paidTyped={paidTyped}
      onPaidTyped={setPaidTyped}
      note={note}
      onNote={setNote}
      missing={missing}
      submitting={submitting}
      submitError={submitError}
      onSubmit={() => {
        setDrawerOpen(false);
        setConfirmOpen(true);
      }}
    />
  );
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const onCreate = tab === 'create';
  const form = onCreate && menu && !result && !menuError;

  return (
    <Box sx={{ maxWidth: form && wide ? 1320 : onCreate ? 760 : 960, mx: 'auto', pb: form && !wide ? 11 : 6 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
        <Typography variant="h5" sx={{ fontWeight: 800 }}>Create Offline Order</Typography>
      </Box>
      <Typography sx={{ fontSize: 14, color: '#6B7280', mb: 2 }}>
        Enter an order for a customer who ordered by phone or in person. Prices come from the live menu. This is a master tool: no cutoff, delivery area or day rules apply.
      </Typography>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="fullWidth"
        sx={{ mb: 2, borderBottom: '1px solid #E5E7EB', '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, fontSize: 15 }, '& .Mui-selected': { color: '#B45309' }, '& .MuiTabs-indicator': { bgcolor: '#F59E0B' } }}
      >
        <Tab value="create" label="Create order" />
        <Tab value="drafts" label={draftCount > 0 ? `Drafts (${draftCount})` : 'Drafts'} />
        <Tab value="orders" label="Recent orders" />
      </Tabs>

      {editError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setEditError('')}>{editError}</Alert>}
      {onCreate && draftNotice && !result && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setDraftNotice('')}>{draftNotice}</Alert>}
      {onCreate && !editing && !result && (
        <Typography sx={{ fontSize: 12.5, color: orderDraft.state.status === 'error' ? '#B45309' : '#6B7280', mb: 1, textAlign: 'right' }} aria-live="polite">
          {orderDraft.state.status === 'saving' ? 'Saving draft…' : orderDraft.state.status === 'saved' ? `Draft saved${orderDraft.state.at ? ' ' + new Date(orderDraft.state.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : ''}` : orderDraft.state.status === 'error' ? 'Could not save the draft. Trying again as you type.' : 'Saved as a draft as you enter it'}
        </Typography>
      )}
      {onCreate && (<>
      {fromCheckout && !result && (
        <Alert severity="info" sx={{ mb: 2 }} onClose={() => setFromCheckout(null)}>
          Started from the abandoned checkout of {fromCheckout.name}.
          {fromCheckout.noCart ? ' Their cart was not saved for this checkout, so add the items yourself.' : ' Check the items, the address and how they pay, then create the order.'}
          {fromCheckout.skipped > 0 ? ` ${fromCheckout.skipped} item${fromCheckout.skipped === 1 ? ' is' : 's are'} no longer on the menu and ${fromCheckout.skipped === 1 ? 'was' : 'were'} left out.` : ''}
        </Alert>
      )}
      {fromCatering && !result && (
        <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={reset} sx={{ textTransform: 'none', fontWeight: 700 }}>Stop</Button>}>
          Started from catering request {fromCatering.requestNo} of {fromCatering.name}
          {fromCatering.total > 0 ? ` (agreed total ${formatMoney(fromCatering.total)}${fromCatering.unpriced ? `, ${fromCatering.unpriced} item${fromCatering.unpriced === 1 ? '' : 's'} not priced` : ''})` : ''}.{' '}
          {fromCatering.defaultName
            ? `${fromCatering.defaultName} is in the order${fromCatering.total > 0 ? ' at the agreed total' : ''}: tap it to change the price, or add other items.`
            : 'No Party Combo food item was found: add the item from the menu and type its price in its Price box.'}
          {fromCatering.noDate ? ' The request has no event date, so pick the delivery day.' : ''} Check the address and how they pay, then create the order.
        </Alert>
      )}
      {fromOrder && !result && (
        <Alert severity={fromOrder.followUp ? 'warning' : 'info'} sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={reset} sx={{ textTransform: 'none', fontWeight: 700 }}>Stop</Button>}>
          Started from the unpaid order {fromOrder.id} of {fromOrder.name}. Check the items, the address and the tip, then press Create: they get a payment link by email, and once it is sent the unpaid order is cancelled.
          {fromOrder.followUp ? ` An offline order (${fromOrder.followUp.orderId}) was already made from it on ${new Date(fromOrder.followUp.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Los_Angeles' })}.` : ''}
        </Alert>
      )}
      {editing && !result && (
        <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={reset} sx={{ textTransform: 'none', fontWeight: 700 }}>Stop editing</Button>}>
          Editing {editing}. Change anything, then press Create: the new order replaces it, the old payment link stops working and the customer gets a new email.
        </Alert>
      )}
      {result?.replaced && (
        <Alert severity={result.replaced.cancelled ? 'success' : 'warning'} sx={{ mb: 2 }}>
          {result.replaced.cancelled
            ? `${result.replaced.orderId} was cancelled and replaced by this order.`
            : `The new order was created, but ${result.replaced.orderId} could not be cancelled (${result.replaced.error || 'unknown reason'}). Check the Recent orders list.`}
        </Alert>
      )}
      {result?.followedUp && (
        <Alert severity={result.followedUp.cancelled ? 'success' : 'warning'} sx={{ mb: 2 }}>
          {followedUpMessage(result.followedUp)}
        </Alert>
      )}
      {result ? (
        <OrderResult result={result} token={token} onAnother={reset} onChanged={() => setListVersion((v) => v + 1)} listed={listRows.find((r) => r.orderId === result.orderId)} />
      ) : menuError ? (
        <Alert severity="error">{menuError}</Alert>
      ) : !menu ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>
      ) : (
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: wide ? 'minmax(0, 1fr) 440px' : 'minmax(0, 1fr)', alignItems: 'start' }}>
          <Box sx={{ display: 'grid', gap: 2, minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <CustomerSection token={token} customer={customer} address={address} onCustomer={setCustomer} onAddress={setAddress} onPickedExisting={setExisting} accountExists={existing} prefillEmail={fromCheckout?.email} />
            <MenuPicker catalog={menu} date={date} onDate={setDate} lines={lines} counts={counts} onAdd={choose} onRemove={takeOne} />
          </Box>
          {/* sticks 12px below the 65px top bar (which stays pinned), so the whole panel is visible */}
          {wide && <Box sx={{ position: 'sticky', top: 77, maxHeight: 'calc(100vh - 89px)', overflowY: 'auto', borderRadius: 2 }}>{summary}</Box>}
        </Box>
      )}
      </>)}

      <Box sx={{ display: tab === 'drafts' ? 'block' : 'none' }}>
        {token && <OrderDrafts token={token} version={draftsVersion} onOpen={(id) => void openDraft(id)} onNew={newOrder} onCount={setDraftCount} />}
      </Box>

      {/* stays mounted (hidden on the create tab) so the list keeps refreshing and a just-created order can be found in it */}
      <Box sx={{ display: tab === 'orders' ? 'block' : 'none' }}>
        <RecentOrders token={token} version={listVersion} onChanged={() => setListVersion((v) => v + 1)} onEdit={(id) => void startEdit(id)} onRows={setListRows} />
      </Box>

      {form && !wide && (
        <>
          <Box sx={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 1200, p: 1.25, bgcolor: '#fff', borderTop: '1px solid #E5E7EB', boxShadow: '0 -4px 16px rgba(0,0,0,0.08)' }}>
            <Button fullWidth variant="contained" onClick={() => setDrawerOpen(true)} startIcon={<IconShoppingCart size={20} />} sx={{ textTransform: 'none', fontWeight: 800, bgcolor: '#F59E0B', color: '#111', '&:hover': { bgcolor: '#D97706' }, justifyContent: 'space-between', px: 2 }}>
              <span>{itemCount === 0 ? 'Your order is empty' : `View order · ${itemCount} item${itemCount === 1 ? '' : 's'}`}</span>
              <span>{preview ? `$${preview.totals.total.toFixed(2)}` : ''}</span>
            </Button>
          </Box>
          <Drawer anchor="bottom" open={drawerOpen} onClose={() => setDrawerOpen(false)} PaperProps={{ sx: { maxHeight: '92vh', borderTopLeftRadius: 16, borderTopRightRadius: 16, bgcolor: '#F5F5F5' } }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 2, pt: 1.5 }}>
              <Typography sx={{ fontWeight: 800 }}>Your order</Typography>
              <IconButton onClick={() => setDrawerOpen(false)} aria-label="Close"><IconX size={20} /></IconButton>
            </Box>
            <Box sx={{ p: 1.5, overflowY: 'auto' }}>{summary}</Box>
          </Drawer>
        </>
      )}

      <ItemOptionsDialog
        open={Boolean(optionsItem) || Boolean(editItem)}
        item={editItem ?? optionsItem}
        editing={editItem ? editLine : null}
        date={editItem && editLine ? editLine.date : optionsDate || date}
        dayLabel={editItem && editLine ? dayChipLabel(editLine.date) : (optionsDate || date) ? dayChipLabel(optionsDate || date) : ''}
        onClose={() => {
          setOptionsItem(null);
          setEditLine(null);
        }}
        onAdd={(line) => {
          if (editItem && editLine) setLines((cur) => replaceLine(cur, editLine.key, line));
          else setLines((cur) => addLine(cur, line));
          setOptionsItem(null);
          setEditLine(null);
        }}
      />

      <Dialog open={errorOpen} onClose={() => setErrorOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800, color: '#B91C1C' }}>The order was NOT created</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: '#111827' }}>{submitError}</DialogContentText>
          <DialogContentText sx={{ mt: 1, fontSize: 13 }}>Nothing was saved and nothing was sent. Fix this and press Create again.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            variant="contained"
            onClick={() => {
              setErrorOpen(false);
              if (!wide) setDrawerOpen(true);
            }}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            OK
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={duplicates !== null} onClose={() => setDuplicates(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 800, color: '#B91C1C', display: 'flex', alignItems: 'center', gap: 1 }}><IconAlertTriangle size={24} />Red flag: possible duplicate</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: '#111827', mb: 1.5 }}>
            {customer.name || 'This customer'} already has {duplicates && duplicates.length === 1 ? 'an order' : 'orders'} for the same date. Nothing was saved yet.
          </DialogContentText>
          {(duplicates ?? []).map((d) => (
            <Box key={d.orderId} sx={{ border: '1px solid #FCA5A5', bgcolor: '#FEF2F2', borderRadius: 1.5, p: 1.25, mb: 1 }}>
              <Typography sx={{ fontWeight: 800, fontSize: 14, wordBreak: 'break-all' }}>{d.orderId}</Typography>
              <Typography sx={{ fontSize: 13, color: '#374151' }}>
                {d.sharedDates.map((x) => dayChipLabel(x)).join(', ')} · ${Number(d.total ?? 0).toFixed(2)} · {d.paymentStatus === 'paid' ? 'paid' : 'waiting for payment'} · {d.status}
              </Typography>
              <Typography sx={{ fontSize: 12, color: '#6B7280' }}>{d.byAdmin ? 'Entered by an admin' : 'Placed on the website'}</Typography>
            </Box>
          ))}
          <DialogContentText sx={{ fontSize: 13, mt: 1 }}>Check the Orders list. Create the order only if this is really a second order.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setDuplicates(null)} sx={{ textTransform: 'none', fontWeight: 700 }}>Go back</Button>
          <Button variant="contained" color="error" onClick={() => { setDuplicates(null); void submit(true); }} sx={{ textTransform: 'none', fontWeight: 700 }}>Create anyway</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Create this order?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {preview ? `$${preview.totals.total.toFixed(2)} for ${customer.name || 'the customer'}. ` : ''}
            {editing ? `This replaces ${editing}: that order is cancelled and its link stops working. ` : ''}
            {payment === 'link'
              ? `A payment link will be emailed to ${customer.email}.`
              : payment === 'zelle'
                ? `Zelle instructions will be emailed to ${customer.email}. The order waits until you mark the Zelle as received.`
                : payment === 'quote'
                  ? 'It will be saved as a quote (paid, method “Quote”). No email is sent to the customer or to support.'
                  : `It will be saved as paid (${paidMethodValue(paidChoice, paidTyped) ?? '?'}) and a confirmation emailed to ${customer.email}.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)} sx={{ textTransform: 'none' }}>Back</Button>
          <Button variant="contained" onClick={() => void submit()} sx={{ textTransform: 'none', fontWeight: 700 }}>Create order</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
