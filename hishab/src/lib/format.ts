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

/**
 * Amount typed by the user, also as a running sum: "120 45 300" or "120+45-20" (space = plus).
 * Accepts ৳, thousand commas, the Unicode minus and Bengali digits. Sums in paisa so 0.1 + 0.2 = 0.30.
 */
export function evalAmount(input: string): { value: number; terms: number; ok: boolean } {
  const s = String(input ?? '')
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[,৳\s]*৳/g, ' ')
    .replace(/,/g, '')
    .replace(/[−–]/g, '-')
    .trim();
  if (!s) return { value: NaN, terms: 0, ok: false };
  const re = /\s*([+-]?)\s*(\d+(?:\.\d*)?|\.\d+)\s*/y;
  let pos = 0, paisa = 0, terms = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      // a trailing operator while still typing ("120 +") is fine
      if (/^\s*[+-]\s*$/.test(s.slice(pos)) && terms) break;
      return { value: NaN, terms, ok: false };
    }
    const v = Math.round(Number(m[2]) * 100);
    paisa += m[1] === '-' ? -v : v;
    terms++;
    pos = re.lastIndex;
  }
  return { value: paisa / 100, terms, ok: terms > 0 };
}

export function parseAmount(s: string): number {
  const r = evalAmount(s);
  return r.ok ? r.value : NaN;
}

/** True when the text is a sum of several amounts (show the running total). */
export const isSum = (s: string) => /\d\s*([+\-\s])\s*[\d.]/.test(String(s).trim()) && evalAmount(s).terms > 1;
