const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ৳ 1,25,000.50 — South-Asian grouping */
export function money(n: number, opts: { hide?: boolean; sign?: boolean; decimals?: boolean } = {}) {
  if (opts.hide) return '৳ ••••';
  const v = Number.isFinite(n) ? n : 0;
  const abs = opts.decimals === false ? Math.round(Math.abs(v)) : Math.abs(v);
  const s = nf.format(abs);
  const sign = v < 0 ? '−' : opts.sign && v > 0 ? '+' : '';
  return `${sign}৳ ${s}`;
}

/** Compact: 1.25 L, 3.4 Cr, 12.5 K */
export function moneyCompact(n: number, hide = false) {
  if (hide) return '৳ ••••';
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  const f = (x: number) => x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2).replace(/\.0+$|(?<=\.\d)0$/, '');
  if (a >= 1e7) return `${sign}৳ ${f(a / 1e7)} Cr`;
  if (a >= 1e5) return `${sign}৳ ${f(a / 1e5)} L`;
  if (a >= 1e3) return `${sign}৳ ${f(a / 1e3)} K`;
  return `${sign}৳ ${nf.format(Math.round(a))}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());
export const monthKey = (iso: string) => iso.slice(0, 7);
export const parseIso = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };

export function dayLabel(iso: string) {
  const t = today();
  const y = isoDate(new Date(Date.now() - 864e5));
  if (iso === t) return 'Today';
  if (iso === y) return 'Yesterday';
  const d = parseIso(iso);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function timeAgo(ts: number | null) {
  if (!ts) return 'never';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString('en-GB');
}

export function parseAmount(s: string): number {
  const n = Number(String(s).replace(/[,\s৳]/g, ''));
  return Number.isFinite(n) ? n : NaN;
}
