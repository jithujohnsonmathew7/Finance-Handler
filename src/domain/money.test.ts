import { describe, expect, it } from 'vitest';
import { currentMonthKey, expenseMonth, formatINR, parseRupeesToPaise, summarize } from './money';

describe('parseRupeesToPaise', () => {
  it('parses rupees and rejects ambiguous values', () => {
    expect(parseRupeesToPaise('10')).toEqual({ paise: 1000 });
    expect(parseRupeesToPaise('10.2')).toEqual({ paise: 1020 });
    expect(parseRupeesToPaise('₹1,250.50')).toEqual({ paise: 125050 });
    expect(parseRupeesToPaise('0')).toHaveProperty('error');
    expect(parseRupeesToPaise('10.999')).toHaveProperty('error');
    expect(parseRupeesToPaise('')).toHaveProperty('error');
  });

  it('caps the amount at one crore', () => {
    expect(parseRupeesToPaise('10000000')).toEqual({ paise: 1000000000 });
    expect(parseRupeesToPaise('10000000.01')).toHaveProperty('error');
  });
});

describe('summarize', () => {
  const rows = [
    { amountPaise: 10000, reimbursedPaise: 4000, status: 'REIMBURSED', purchaseDate: '2026-12-02', submittedAt: '', category: 'Food' },
    { amountPaise: 5000, reimbursedPaise: 0, status: 'PENDING_REVIEW', purchaseDate: '2026-12-03', submittedAt: '', category: 'Food' },
    { amountPaise: 8000, reimbursedPaise: 0, status: 'REJECTED', purchaseDate: '2026-11-01', submittedAt: '', category: 'Travel' },
  ];

  it('keeps rejected expenses out of outstanding and shows partial payments', () => {
    const summary = summarize(rows, new Date(2026, 11, 16));
    expect(summary.spentPaise).toBe(15000);
    expect(summary.reimbursedPaise).toBe(4000);
    expect(summary.outstandingPaise).toBe(11000);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.reimbursedCountPercent).toBe(50);
    expect(summary.reimbursedAmountPercent).toBe(26.7);
    expect(summary.byCategory[0]).toMatchObject({ category: 'Food', paise: 15000 });
    expect(formatINR(summary.outstandingPaise)).toContain('110');
  });

  it('groups a purchase into its month and names the current month', () => {
    expect(expenseMonth({ purchaseDate: '2026-11-04', submittedAt: '2026-12-01T00:00:00.000Z' })).toBe('2026-11');
    expect(expenseMonth({ purchaseDate: '', submittedAt: '2026-12-01T00:00:00.000Z' })).toBe('2026-12');
    expect(currentMonthKey(new Date(2026, 11, 19))).toBe('2026-12');
    const summary = summarize(rows, new Date(2026, 11, 16));
    expect(summary.byMonth.find((item) => item.key === '2026-12')?.paise).toBe(15000);
    expect(summary.byMonth.find((item) => item.key === '2026-11')?.paise).toBe(0);
  });

  it('does not invent percentages when every expense was rejected', () => {
    const summary = summarize([
      { amountPaise: 100, reimbursedPaise: 0, status: 'REJECTED', purchaseDate: '2026-01-01', submittedAt: '', category: '' },
    ]);
    expect(summary.outstandingPaise).toBe(0);
    expect(summary.reimbursedCountPercent).toBeNull();
    expect(summary.reimbursedAmountPercent).toBeNull();
  });
});
