'use client';

import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, Skeleton } from '@mui/material';
import { IconDownload } from '@tabler/icons-react';
import { count, dayWithWeekday, EmptyNote, Kpi, KpiGrid, money2, rangeText, Section, SimpleTable } from './ui';
import { downloadCSV, escapeCSVValue } from '@/utils/csv';
import type { UpsellReport } from '@/utils/upsellReport';

type Answer = UpsellReport & { range: { from: string; to: string } };

/** 12.3%, or two decimals under 1% so a small share never shows as 0.0% */
const pct = (v: number) => `${(v * 100).toFixed(v > 0 && v < 0.01 ? 2 : 1)}%`;

/** Items customers added on the checkout "Room for one more?" screen, for the chosen dates, against all paid orders. */
export default function UpsellTab({ token, range }: { token: string; range: { from: string; to: string } }) {
  const [data, setData] = useState<Answer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ from: range.from, to: range.to });
    fetch(`/api/admin/business-dashboard/upsell?${params}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || 'Could not load the upsell report');
        setData(body.data);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load the upsell report');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, range.from, range.to, reload]);

  if (error) return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => setReload((n) => n + 1)}>Try again</Button>}>{error}</Alert>;
  if (!data) return <Box sx={{ display: 'grid', gap: 2 }}><Skeleton variant="rounded" height={130} /><Skeleton variant="rounded" height={300} /></Box>;

  const { totals } = data;
  const download = () => {
    const rows: Array<Array<string | number>> = [
      ['Order', 'Date', 'Customer Name', 'Order Gross', 'Upsell Item', 'Upsell Item Qty', 'Upsell Item Value', 'Refunded'],
      ...data.rows.map((r) => [r.orderId, r.day, r.customerName, r.orderGross.toFixed(2), r.item, r.quantity, r.value.toFixed(2), r.refunded ? 'Yes' : '']),
      [],
      ['Total orders', totals.orders, '', 'Total order value', totals.orderValue.toFixed(2)],
      ['Orders with upsell', totals.upsellOrders, pct(totals.orderRatio), 'Upsell value', totals.upsellValue.toFixed(2), pct(totals.valueRatio)],
    ];
    downloadCSV('﻿' + rows.map((r) => r.map((c) => escapeCSVValue(c)).join(',')).join('\r\n'), `upsell-${data.range.from}-to-${data.range.to}.csv`);
  };

  return (
    <Box sx={{ opacity: loading ? 0.55 : 1, transition: 'opacity 150ms' }}>
      <Section title="Upsell" subtitle={`${rangeText(data.range)} · paid orders · order value = food subtotal`}>
        <KpiGrid cols={4}>
          <Kpi label="Orders with upsell" value={pct(totals.orderRatio)} sub={`${count(totals.upsellOrders)} of ${count(totals.orders)} orders`} />
          <Kpi label="Upsell value" value={pct(totals.valueRatio)} sub={`${money2(totals.upsellValue)} of ${money2(totals.orderValue)}`} />
          <Kpi label="Upsell items sold" value={count(totals.upsellUnits)} />
          <Kpi label="Avg upsell per order" value={totals.upsellOrders ? money2(totals.upsellValue / totals.upsellOrders) : '–'} sub="orders that took one" />
        </KpiGrid>
      </Section>

      <Section title="Items picked">
        {data.items.length === 0 ? (
          <EmptyNote>No upsell items in these dates.</EmptyNote>
        ) : (
          <SimpleTable head={['Item', 'Orders', 'Qty', 'Value']} rows={data.items.map((i) => [i.item, count(i.orders), count(i.quantity), money2(i.value)])} />
        )}
      </Section>

      <Section
        title="Orders with an upsell"
        subtitle={`${count(data.rows.length)} ${data.rows.length === 1 ? 'line' : 'lines'}`}
        action={data.rows.length > 0 ? <Button size="small" variant="outlined" startIcon={<IconDownload size={16} />} onClick={download} sx={{ textTransform: 'none' }}>CSV</Button> : undefined}
      >
        {data.rows.length === 0 ? (
          <EmptyNote>No orders took an upsell item in these dates.</EmptyNote>
        ) : (
          <SimpleTable
            head={['Order', 'Date', 'Customer', 'Order gross', 'Upsell item', 'Qty', 'Value']}
            align={['left', 'left', 'left', 'right', 'left', 'right', 'right']}
            phoneHide={[1]}
            rows={data.rows.map((r) => [
              r.orderId,
              dayWithWeekday(r.day),
              r.customerName || '–',
              money2(r.orderGross),
              <Box key="i" component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                {r.item}
                {r.refunded && <Chip label="Refunded" size="small" sx={{ height: 18, fontSize: 11 }} />}
              </Box>,
              count(r.quantity),
              money2(r.value),
            ])}
          />
        )}
      </Section>
    </Box>
  );
}
