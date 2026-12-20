import { useMemo, useState, type ReactNode } from 'react';
import { Download, Table2, BarChart3 } from 'lucide-react';
import { useFinance, snapshot, stockValueAt, isPassive } from '@/lib/finance';
import { lastMonths, monthEnd, shortMonth } from '@/lib/dates';
import { money, monthKey, monthLabel, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { AreaChart, BarChart, HBars, DataTable, SERIES } from '@/components/charts';
import { Button, Card, IconButton, PageHeader, Segmented, Skeleton } from '@/components/ui';

type Range = '6' | '12' | '24';

export default function Reports() {
  const f = useFinance();
  const { hide } = usePrefs();
  const [range, setRange] = useState<Range>('12');
  const months = useMemo(() => lastMonths(Number(range), monthKey(today())), [range]);
  const labels = months.map((m, i) => (i === 0 || m.endsWith('-01') ? `${shortMonth(m)} ${m.slice(2, 4)}` : shortMonth(m)));
  const cur = monthKey(today());

  const netWorth = useMemo(() => months.map((m) => {
    if (m === cur) return f.netWorth;
    const d = monthEnd(m);
    const s = snapshot(f.data, d);
    return s.cashTotal + s.receivable - s.payable + s.emiReceivable + s.fixedValue + stockValueAt(f.trades, f.dividends, f.prices, d);
  }), [months, f, cur]);

  const flow = useMemo(() => {
    const inc = months.map(() => 0), exp = months.map(() => 0), passive = months.map(() => 0);
    const idx = new Map(months.map((m, i) => [m, i]));
    for (const t of f.transactions) {
      const i = idx.get(t.date.slice(0, 7));
      if (i === undefined) continue;
      if (t.type === 'income') { inc[i] += t.amount; if (isPassive(t, f.categoryById.get(t.categoryId)?.name)) passive[i] += t.amount; }
      else if (t.type === 'expense') exp[i] += t.amount;
    }
    return { inc, exp, passive };
  }, [months, f.transactions, f.categoryById]);

  const from = months[0] + '-01';
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of f.transactions) if (t.type === 'expense' && t.date >= from) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + t.amount);
    const list = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top = list.slice(0, 8).map(([id, v]) => { const c = f.categoryById.get(id); return { label: c?.name ?? 'Uncategorised', value: v, color: c?.color ?? '#94a3b8' }; });
    const rest = list.slice(8).reduce((s, [, v]) => s + v, 0);
    return rest ? [...top, { label: 'Everything else', value: rest, color: 'var(--viz-axis)' }] : top;
  }, [f.transactions, f.categoryById, from]);

  const passiveSources = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of f.transactions) {
      if (t.date < from || !isPassive(t, f.categoryById.get(t.categoryId)?.name)) continue;
      const k = t.refType === 'dividend' ? 'Dividends' : t.refType === 'fixed' ? 'Savings & bond profit' : t.refType === 'loan' ? 'Loan interest' : (f.categoryById.get(t.categoryId)?.name ?? 'Other');
      m.set(k, (m.get(k) ?? 0) + t.amount);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, value], i) => ({ label, value, color: SERIES[i] }));
  }, [f.transactions, f.categoryById, from]);

  const totals = {
    inc: flow.inc.reduce((a, b) => a + b, 0), exp: flow.exp.reduce((a, b) => a + b, 0), passive: flow.passive.reduce((a, b) => a + b, 0),
  };
  const savingsRate = totals.inc ? Math.round(((totals.inc - totals.exp) / totals.inc) * 100) : 0;
  const coverage = totals.exp ? Math.round((totals.passive / totals.exp) * 100) : 0;
  const change = netWorth.length > 1 ? netWorth[netWorth.length - 1] - netWorth[0] : 0;

  function exportCsv() {
    const rows = [['Date', 'Type', 'Amount', 'Account', 'To account', 'Category', 'Payee', 'Note']];
    for (const t of f.transactions.filter((x) => x.date >= from).slice().reverse()) {
      rows.push([t.date, t.type, String(t.amount), f.accountById.get(t.accountId)?.name ?? '', f.accountById.get(t.toAccountId)?.name ?? '',
        f.categoryById.get(t.categoryId)?.name ?? '', t.payee, t.note]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `hishab-transactions-${months[0]}-to-${cur}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  if (!f.ready) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" subtitle={`${monthLabel(months[0])} – ${monthLabel(cur)}`} action={<Button variant="secondary" onClick={exportCsv}><Download size={16} /> CSV</Button>} />
      <div className="sm:w-72"><Segmented<Range> value={range} onChange={setRange} options={[{ value: '6', label: '6 months' }, { value: '12', label: '1 year' }, { value: '24', label: '2 years' }]} /></div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Net worth change" value={money(change, { hide, sign: true, decimals: false })} />
        <Kpi label="Saved of income" value={`${savingsRate}%`} />
        <Kpi label="Spent per month" value={money(totals.exp / months.length, { hide, decimals: false })} />
        <Kpi label="Passive covers" value={`${coverage}% of spending`} />
      </div>

      <ChartCard title="Net worth" note="Past months value shares at cost; this month at your latest prices."
        table={<DataTable headers={['Month', 'Net worth']} rows={months.map((m, i) => [monthLabel(m), money(netWorth[i], { hide, decimals: false })])} />}>
        <AreaChart labels={labels} values={netWorth} hide={hide} name="Net worth" />
      </ChartCard>

      <ChartCard title="Money in vs money out"
        table={<DataTable headers={['Month', 'Income', 'Spending', 'Saved']} rows={months.map((m, i) => [monthLabel(m), money(flow.inc[i], { hide, decimals: false }), money(flow.exp[i], { hide, decimals: false }), money(flow.inc[i] - flow.exp[i], { hide, decimals: false })])} />}>
        <BarChart labels={labels} hide={hide} series={[{ name: 'Income', color: SERIES[2], values: flow.inc }, { name: 'Spending', color: SERIES[1], values: flow.exp }]} />
      </ChartCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Where the money went" table={<DataTable headers={['Category', 'Spent']} rows={byCat.map((c) => [c.label, money(c.value, { hide, decimals: false })])} />}>
          <HBars items={byCat} hide={hide} empty="No spending in this period" />
        </ChartCard>
        <ChartCard title="Passive income" note="Dividends, savings & bond profit, loan interest, rent."
          table={<DataTable headers={['Month', 'Passive income']} rows={months.map((m, i) => [monthLabel(m), money(flow.passive[i], { hide, decimals: false })])} />}>
          {totals.passive > 0 ? (
            <div className="space-y-5">
              <BarChart labels={labels} hide={hide} height={160} series={[{ name: 'Passive income', color: SERIES[6], values: flow.passive }]} />
              <HBars items={passiveSources} hide={hide} />
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-400">No passive income recorded in this period yet</p>}
        </ChartCard>
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return <Card><p className="text-xs text-slate-500">{label}</p><p className="tabular mt-1 text-lg font-semibold">{value}</p></Card>;
}

function ChartCard({ title, note, table, children }: { title: string; note?: string; table: ReactNode; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div><h2 className="font-semibold">{title}</h2>{note && <p className="text-xs text-slate-500">{note}</p>}</div>
        <IconButton label={asTable ? 'Show chart' : 'Show table'} onClick={() => setAsTable((v) => !v)}>{asTable ? <BarChart3 size={16} /> : <Table2 size={16} />}</IconButton>
      </div>
      {asTable ? table : children}
    </Card>
  );
}
