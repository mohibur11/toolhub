import { describe, expect, it } from 'vitest';
import { computeShares, describeSplit, largestRemainder, SplitError, validatePayers } from './split';
import { formatMoney, isSumInput, minorToInput, toMinor } from './money';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('largestRemainder', () => {
  it('sums exactly to total', () => {
    expect(largestRemainder(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(largestRemainder(10, [1, 0, 1])).toEqual([5, 0, 5]);
    expect(sum(largestRemainder(9999, [3, 7, 11, 13]))).toBe(9999);
  });
  it('never gives remainder to zero weights', () => {
    expect(largestRemainder(1, [0, 0, 1])).toEqual([0, 0, 1]);
  });
});

describe('computeShares', () => {
  it('EQUAL splits remainder deterministically by email', () => {
    const shares = computeShares(10000, 'EQUAL', [{ email: 'c@x' }, { email: 'a@x' }, { email: 'b@x' }]);
    expect(shares).toEqual([
      { email: 'a@x', shareMinor: 3334 },
      { email: 'b@x', shareMinor: 3333 },
      { email: 'c@x', shareMinor: 3333 },
    ]);
  });

  it('EXACT requires sum to match', () => {
    expect(() =>
      computeShares(1000, 'EXACT', [
        { email: 'a', value: 500 },
        { email: 'b', value: 400 },
      ]),
    ).toThrow(SplitError);
    const ok = computeShares(1000, 'EXACT', [
      { email: 'a', value: 1000 },
      { email: 'b', value: 0 },
    ]);
    expect(ok).toEqual([{ email: 'a', shareMinor: 1000, input: 1000 }]);
  });

  it('EXACT splits what the amounts leave equally between the people sharing the rest', () => {
    // 1000 total: Alice had 150 of her own, Bob 250; the other 600 is shared by all four.
    const all = computeShares(100000, 'EXACT', [
      { email: 'alice', value: 15000, rest: true },
      { email: 'bob', value: 25000, rest: true },
      { email: 'carol', value: 0, rest: true },
      { email: 'dave', rest: true },
    ]);
    expect(all).toEqual([
      { email: 'alice', shareMinor: 30000, input: 15000, rest: true },
      { email: 'bob', shareMinor: 40000, input: 25000, rest: true },
      { email: 'carol', shareMinor: 15000, input: 0, rest: true },
      { email: 'dave', shareMinor: 15000, input: 0, rest: true },
    ]);
    // Only Carol and Dave share the rest; Alice and Bob pay just their own items.
    const some = computeShares(100000, 'EXACT', [
      { email: 'alice', value: 15000 },
      { email: 'bob', value: 25000 },
      { email: 'carol', rest: true },
      { email: 'dave', rest: true },
    ]);
    expect(some.map((s) => s.shareMinor)).toEqual([15000, 25000, 30000, 30000]);
  });

  it('EXACT spreads the odd paisa of the rest deterministically and keeps the total exact', () => {
    const r = computeShares(1001, 'EXACT', [
      { email: 'c', value: 100, rest: true },
      { email: 'a', rest: true },
      { email: 'b', rest: true },
    ]);
    expect(sum(r.map((s) => s.shareMinor))).toBe(1001);
    // 901 left / 3 = 300.33: the extra paisa goes to the first email in order ("a").
    expect(r).toEqual([
      { email: 'c', shareMinor: 400, input: 100, rest: true },
      { email: 'a', shareMinor: 301, input: 0, rest: true },
      { email: 'b', shareMinor: 300, input: 0, rest: true },
    ]);
  });

  it('EXACT refuses a leftover nobody shares, and amounts over the total', () => {
    expect(() => computeShares(1000, 'EXACT', [{ email: 'a', value: 400 }, { email: 'b' }])).toThrow(/tick who shares the rest/);
    expect(() => computeShares(1000, 'EXACT', [{ email: 'a', value: 700, rest: true }, { email: 'b', value: 400 }])).toThrow(/more than the total/);
    // All assigned: people sharing the rest get nothing extra.
    expect(computeShares(1000, 'EXACT', [{ email: 'a', value: 1000, rest: true }, { email: 'b', rest: true }])).toEqual([
      { email: 'a', shareMinor: 1000, input: 1000, rest: true },
    ]);
  });

  it('describes splits for the sheet', () => {
    const name = (e: string) => e.toUpperCase();
    const shares = computeShares(100000, 'EXACT', [
      { email: 'a', value: 15000, rest: true },
      { email: 'b', rest: true },
    ]);
    expect(describeSplit('EXACT', shares, name, 'BDT')).toBe(`Amounts: A ${formatMoney(15000, 'BDT')}; rest split equally: A, B`);
    expect(describeSplit('EQUAL', computeShares(10, 'EQUAL', [{ email: 'a' }, { email: 'b' }]), name)).toBe('Equal: A, B');
  });

  it('PERCENT requires 100 and rounds exactly', () => {
    expect(() =>
      computeShares(1000, 'PERCENT', [
        { email: 'a', value: 50 },
        { email: 'b', value: 49 },
      ]),
    ).toThrow(/100%/);
    const shares = computeShares(1000, 'PERCENT', [
      { email: 'a', value: 33.33 },
      { email: 'b', value: 33.33 },
      { email: 'c', value: 33.34 },
    ]);
    expect(sum(shares.map((s) => s.shareMinor))).toBe(1000);
  });

  it('SHARES is weight-proportional', () => {
    const shares = computeShares(9000, 'SHARES', [
      { email: 'couple', value: 2 },
      { email: 'single', value: 1 },
    ]);
    expect(shares.map((s) => s.shareMinor)).toEqual([6000, 3000]);
  });

  it('rejects empty, duplicate, and non-positive amounts', () => {
    expect(() => computeShares(100, 'EQUAL', [])).toThrow(SplitError);
    expect(() => computeShares(100, 'EQUAL', [{ email: 'a' }, { email: 'a' }])).toThrow(SplitError);
    expect(() => computeShares(0, 'EQUAL', [{ email: 'a' }])).toThrow(SplitError);
    expect(() => computeShares(1.5, 'EQUAL', [{ email: 'a' }])).toThrow(SplitError);
  });

  it('random splits always sum to amount', () => {
    for (let t = 0; t < 1000; t++) {
      const amount = 1 + Math.floor(Math.random() * 1_000_000);
      const n = 1 + Math.floor(Math.random() * 10);
      const inputs = Array.from({ length: n }, (_, i) => ({ email: `p${i}`, value: 1 + Math.floor(Math.random() * 5) }));
      const shares = computeShares(amount, 'SHARES', inputs);
      expect(sum(shares.map((s) => s.shareMinor))).toBe(amount);
    }
  });
});

describe('validatePayers', () => {
  it('accepts multiple payers summing to total', () => {
    expect(
      validatePayers(1000, [
        { email: 'a', amountMinor: 600 },
        { email: 'b', amountMinor: 400 },
      ]),
    ).toHaveLength(2);
  });
  it('rejects mismatched totals and no payer', () => {
    expect(() => validatePayers(1000, [{ email: 'a', amountMinor: 900 }])).toThrow(SplitError);
    expect(() => validatePayers(1000, [])).toThrow(SplitError);
  });
});

describe('money', () => {
  it('parses user input to minor units without float drift', () => {
    expect(toMinor('1.005', 'USD')).toBe(101);
    expect(toMinor('1,250.5', 'BDT')).toBe(125050);
    expect(toMinor('0.1', 'USD') + toMinor('0.2', 'USD')).toBe(30);
    expect(toMinor('100', 'JPY')).toBe(100);
    expect(toMinor('abc', 'USD')).toBeNaN();
    expect(toMinor('', 'USD')).toBeNaN();
  });
  it('formats', () => {
    expect(formatMoney(125050, 'BDT')).toBe('৳1,250.50');
    expect(formatMoney(-500, 'USD')).toBe('-$5.00');
    expect(formatMoney(-500, 'USD', { abs: true })).toBe('$5.00');
    expect(minorToInput(125050, 'BDT')).toBe('1250.50');
  });
});

describe('typed sums', () => {
  it('adds amounts separated by spaces or +, subtracts with -', () => {
    expect(toMinor('120 45 300', 'BDT')).toBe(46500);
    expect(toMinor('120+45-20', 'BDT')).toBe(14500);
    expect(toMinor('100  -  30  + 5', 'BDT')).toBe(7500);
    expect(toMinor('0.1 0.2', 'USD')).toBe(30);
    expect(toMinor('1,250.5 49.5', 'BDT')).toBe(130000);
  });
  it('accepts Bengali digits, the unicode minus and a trailing plus while typing', () => {
    expect(toMinor('১২০ ৮০', 'BDT')).toBe(20000);
    expect(toMinor('500 \u2212200', 'BDT')).toBe(30000);
    expect(toMinor('120 +', 'BDT')).toBe(12000);
  });
  it('still rejects anything that is not numbers', () => {
    expect(toMinor('12a', 'BDT')).toBeNaN();
    expect(toMinor('', 'BDT')).toBeNaN();
    expect(isSumInput('120 45')).toBe(true);
    expect(isSumInput('120')).toBe(false);
  });
});
