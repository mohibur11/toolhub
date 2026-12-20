import type { Dividend, Instrument, Price, Trade } from './schema';

export interface Holding {
  instrument: Instrument;
  qty: number;
  cost: number;          // remaining cost basis, incl. commission & fees
  avgCost: number;
  price: number;         // latest known price (falls back to avg cost)
  priceDate: string;
  hasPrice: boolean;
  marketValue: number;
  unrealized: number;
  unrealizedPct: number;
  realized: number;      // from sells
  dividendNet: number;   // cash dividends received (after tax)
  dividendTax: number;
  bonusShares: number;
  invested: number;      // total money put in (buys incl. fees)
  trades: Trade[];
  dividends: Dividend[];
}

/** Money that leaves (−) or enters (+) the BO account for a trade. */
export function tradeCash(t: Trade) {
  const gross = (Number(t.qty) || 0) * (Number(t.price) || 0);
  const fees = (Number(t.commission) || 0) + (Number(t.otherFees) || 0);
  return t.side === 'sell' ? gross - fees : -(gross + fees);
}

export function computeHoldings(instruments: Instrument[], trades: Trade[], dividends: Dividend[], prices: Price[]) {
  const latest = new Map<string, Price>();
  for (const p of prices) {
    const cur = latest.get(p.instrumentId);
    if (!cur || p.date > cur.date || (p.date === cur.date && p.updatedAt > cur.updatedAt)) latest.set(p.instrumentId, p);
  }
  const out = new Map<string, Holding>();
  for (const ins of instruments) {
    const ts = trades.filter((t) => t.instrumentId === ins.id);
    const ds = dividends.filter((d) => d.instrumentId === ins.id);
    type Ev = { date: string; order: number; t?: Trade; d?: Dividend };
    const evs: Ev[] = [
      ...ts.map((t) => ({ date: t.date, order: t.side === 'sell' ? 2 : 0, t })),
      ...ds.filter((d) => d.type === 'stock').map((d) => ({ date: d.payDate || d.recordDate, order: 1, d })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

    let qty = 0, cost = 0, realized = 0, invested = 0, bonus = 0;
    for (const e of evs) {
      if (e.t) {
        const q = Number(e.t.qty) || 0;
        if (e.t.side === 'sell') {
          const avg = qty > 0 ? cost / qty : 0;
          const sold = Math.min(q, qty);
          realized += tradeCash(e.t) - avg * sold;
          cost -= avg * sold;
          qty -= sold;
        } else {
          qty += q;
          const c = -tradeCash(e.t);
          cost += c;
          invested += c;
        }
      } else if (e.d) {
        qty += Number(e.d.bonusShares) || 0;
        bonus += Number(e.d.bonusShares) || 0;
      }
    }
    if (qty < 1e-9) { qty = 0; cost = 0; }
    const lp = latest.get(ins.id);
    const avgCost = qty ? cost / qty : 0;
    const price = lp ? lp.price : avgCost;
    const marketValue = qty * price;
    const cashDivs = ds.filter((d) => d.type === 'cash');
    out.set(ins.id, {
      instrument: ins, qty, cost, avgCost, price, priceDate: lp?.date ?? '', hasPrice: !!lp,
      marketValue, unrealized: marketValue - cost, unrealizedPct: cost ? ((marketValue - cost) / cost) * 100 : 0,
      realized, dividendNet: cashDivs.reduce((s, d) => s + (Number(d.net) || 0), 0),
      dividendTax: cashDivs.reduce((s, d) => s + (Number(d.tax) || 0), 0), bonusShares: bonus, invested,
      trades: ts.slice().sort((a, b) => b.date.localeCompare(a.date)), dividends: ds.slice().sort((a, b) => (b.payDate || b.recordDate).localeCompare(a.payDate || a.recordDate)),
    });
  }
  return out;
}

/** Shares held at the end of a date (for dividend record dates). */
export function qtyAt(instrumentId: string, date: string, trades: Trade[], dividends: Dividend[]) {
  let q = 0;
  for (const t of trades) if (t.instrumentId === instrumentId && t.date <= date) q += t.side === 'sell' ? -t.qty : t.qty;
  for (const d of dividends) if (d.instrumentId === instrumentId && d.type === 'stock' && (d.payDate || d.recordDate) <= date) q += d.bonusShares;
  return Math.max(0, q);
}

export const SECTORS = ['Bank', 'NBFI', 'Insurance', 'Pharmaceuticals', 'Fuel & Power', 'Telecom', 'Engineering', 'Food & Allied', 'Textile', 'Cement', 'Ceramics', 'IT', 'Tannery', 'Jute', 'Paper', 'Services & Real Estate', 'Travel & Leisure', 'Miscellaneous', 'Mutual Fund', 'Bond'];

export const COMMISSION_KEY = 'hishab.commissionPct';
export const DIV_TAX_KEY = 'hishab.dividendTaxPct';
export function getNum(key: string, d: number) { try { const v = Number(localStorage.getItem(key)); return Number.isFinite(v) && localStorage.getItem(key) !== null ? v : d; } catch { return d; } }
export function setNum(key: string, v: number) { try { localStorage.setItem(key, String(v)); } catch { /* ignore */ } }
