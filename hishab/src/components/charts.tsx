import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { moneyCompact, money } from '@/lib/format';

export const SERIES = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTicks(min: number, max: number, count = 4) {
  if (min === max) { max = min + 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

const axisLabel = (v: number, hide: boolean) => (hide ? '' : moneyCompact(v).replace('৳ ', ''));

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-slate-900 px-3 py-2 text-xs text-white shadow-lg dark:bg-white dark:text-slate-900"
      style={{ left, top: y - 8 }}>
      {children}
    </div>
  );
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
      {items.map((i) => (
        <span key={i.name} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />{i.name}</span>
      ))}
    </div>
  );
}

/* ── Line / area over time ─────────────────────────────────────────── */
export function AreaChart({ labels, values, height = 200, color = SERIES[0], hide = false, name = 'Value' }:
  { labels: string[]; values: number[]; height?: number; color?: string; hide?: boolean; name?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const ticks = useMemo(() => niceTicks(Math.min(0, ...values), Math.max(0, ...values)), [values]);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const iw = Math.max(1, width - pad.l - pad.r), ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (values.length > 1 ? (i / (values.length - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
  const area = `${line} L${x(values.length - 1)},${y(Math.max(lo, 0))} L${x(0)},${y(Math.max(lo, 0))} Z`;
  const gid = useMemo(() => `g${Math.random().toString(36).slice(2)}`, []);
  const empty = values.every((v) => !v);

  return (
    <div ref={ref} className="relative select-none" style={{ height }}>
      {empty && <p className="pt-16 text-center text-sm text-slate-400">Nothing to chart yet</p>}
      {width > 0 && !empty && (
        <svg width={width} height={height} role="img" aria-label={name}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGElement).getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left - pad.l) / iw) * (values.length - 1));
            setHover(Math.max(0, Math.min(values.length - 1, i)));
          }}>
          <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.22" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth={t === 0 ? 1.5 : 1} />
              <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--viz-axis)" className="tabular">{axisLabel(t, hide)}</text>
            </g>
          ))}
          {labels.map((l, i) => i % Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(iw / 46)))) === 0 && (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--viz-axis)">{l}</text>
          ))}
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
            <path d={area} fill={`url(#${gid})`} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </motion.g>
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--viz-axis)" strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(values[hover])} r={5} fill={color} stroke="var(--viz-surface)" strokeWidth={2} />
            </g>
          )}
          <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent" />
        </svg>
      )}
      {hover !== null && width > 0 && (
        <Tooltip x={x(hover)} y={y(values[hover])} width={width}>
          <div className="opacity-70">{labels[hover]}</div>
          <div className="tabular font-semibold">{money(values[hover], { hide, decimals: false })}</div>
        </Tooltip>
      )}
    </div>
  );
}

/* ── Grouped vertical bars ─────────────────────────────────────────── */
export function BarChart({ labels, series, height = 220, hide = false }:
  { labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number; hide?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 44, r: 8, t: 12, b: 24 };
  const all = series.flatMap((s) => s.values);
  const ticks = useMemo(() => niceTicks(Math.min(0, ...all), Math.max(0, ...all)), [all.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const iw = Math.max(1, width - pad.l - pad.r), ih = height - pad.t - pad.b;
  const band = iw / Math.max(1, labels.length);
  const gap = 2;
  const bw = Math.min(24, Math.max(3, (band * 0.7 - gap * (series.length - 1)) / series.length));
  const groupW = bw * series.length + gap * (series.length - 1);
  const y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const y0 = y(0);
  const empty = all.every((v) => !v);

  const barPath = (x: number, v: number) => {
    const top = y(v), h = Math.abs(y0 - top), r = Math.min(4, h, bw / 2);
    if (h < 0.5) return '';
    if (v >= 0) return `M${x},${y0} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y0} Z`;
    return `M${x},${y0} V${top - r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top - r} V${y0} Z`;
  };

  return (
    <div className="space-y-3">
      {series.length > 1 && <Legend items={series} />}
      <div ref={ref} className="relative select-none" style={{ height }}>
        {empty && <p className="pt-16 text-center text-sm text-slate-400">Nothing to chart yet</p>}
        {width > 0 && !empty && (
          <svg width={width} height={height} role="img" aria-label={series.map((s) => s.name).join(', ')} onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth={t === 0 ? 1.5 : 1} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--viz-axis)" className="tabular">{axisLabel(t, hide)}</text>
              </g>
            ))}
            <motion.g initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
            {labels.map((l, i) => {
              const gx = pad.l + band * i + (band - groupW) / 2;
              return (
                <g key={i} onMouseEnter={() => setHover(i)}>
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill={hover === i ? 'var(--viz-grid)' : 'transparent'} opacity={0.5} />
                  {series.map((s, k) => (
                    <path key={s.name} d={barPath(gx + k * (bw + gap), s.values[i] ?? 0)} fill={s.color} />
                  ))}
                  {i % Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(iw / 46)))) === 0 && (
                    <text x={pad.l + band * i + band / 2} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--viz-axis)">{l}</text>
                  )}
                </g>
              );
            })}
            </motion.g>
          </svg>
        )}
        {hover !== null && width > 0 && (
          <Tooltip x={pad.l + band * hover + band / 2} y={y(Math.max(0, ...series.map((s) => s.values[hover] ?? 0)))} width={width}>
            <div className="mb-1 opacity-70">{labels[hover]}</div>
            {series.map((s) => (
              <div key={s.name} className="flex items-center gap-2 whitespace-nowrap">
                <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                <span className="opacity-80">{s.name}</span>
                <span className="tabular ml-auto pl-3 font-semibold">{money(s.values[hover] ?? 0, { hide, decimals: false })}</span>
              </div>
            ))}
          </Tooltip>
        )}
      </div>
    </div>
  );
}

/* ── Horizontal bars (ranked parts of a whole) ─────────────────────── */
export function HBars({ items, hide = false, total, empty = 'Nothing to show yet' }:
  { items: { label: string; value: number; color: string; sub?: string }[]; hide?: boolean; total?: number; empty?: string }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const sum = total ?? items.reduce((s, i) => s + Math.max(0, i.value), 0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => setHover(null), [items.length]);
  if (!items.length) return <p className="py-8 text-center text-sm text-slate-400">{empty}</p>;
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={it.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: it.color }} />{it.label}</span>
            <span className="tabular shrink-0 text-slate-600 dark:text-slate-300">
              {money(it.value, { hide, decimals: false })}
              <span className="ml-2 text-xs text-slate-400">{sum ? `${Math.round((Math.max(0, it.value) / sum) * 100)}%` : ''}</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <motion.div className="h-full rounded-full" style={{ background: it.color, opacity: hover === null || hover === i ? 1 : 0.45 }}
              initial={{ width: 0 }} animate={{ width: `${(Math.max(0, it.value) / max) * 100}%` }} transition={{ delay: i * 0.04, duration: 0.6, ease: 'easeOut' }} />
          </div>
          {it.sub && <div className="mt-0.5 text-xs text-slate-400">{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

/* ── Table view (accessibility; every chart gets one) ──────────────── */
export function DataTable({ headers, rows }: { headers: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500">{headers.map((h, i) => <th key={h} className={`py-1.5 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-slate-100 dark:border-slate-800">{r.map((c, j) => <td key={j} className={`py-1.5 ${j ? 'tabular text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
