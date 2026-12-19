const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** One crore rupees, stored as paise. */
export const MAX_PAISE = 1_00_00_000 * 100;

export function parseRupeesToPaise(raw: string): { paise: number } | { error: string } {
  const trimmed = raw.trim().replace(/₹/g, '').replace(/,/g, '').replace(/\s/g, '');
  if (!trimmed) return { error: 'Enter the amount.' };
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return { error: 'Use a positive amount with at most 2 decimal places.' };
  }
  const [rupees, fraction = ''] = trimmed.split('.');
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0) return { error: 'Enter an amount greater than zero.' };
  if (paise > MAX_PAISE) return { error: `Amount cannot exceed ${formatINR(MAX_PAISE)}.` };
  return { paise };
}

export function formatINR(paise: number): string {
  return inr.format(paise / 100);
}

export function formatINRCompact(paise: number): string {
  const rupees = paise / 100;
  const sign = rupees < 0 ? '-' : '';
  const abs = Math.abs(rupees);
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  return formatINR(paise);
}

export function percent(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export type MoneyRow = {
  amountPaise: number;
  reimbursedPaise: number;
  status: string;
  purchaseDate: string;
  submittedAt: string;
  category: string;
};

export type MoneySummary = {
  submittedCount: number;
  activeCount: number;
  rejectedCount: number;
  spentPaise: number;
  reimbursedPaise: number;
  outstandingPaise: number;
  pendingReviewCount: number;
  pendingReviewPaise: number;
  inReviewCount: number;
  inReviewPaise: number;
  needsInfoCount: number;
  reimbursedCount: number;
  awaitingCount: number;
  reimbursedCountPercent: number | null;
  awaitingCountPercent: number | null;
  reimbursedAmountPercent: number | null;
  byStatus: { status: string; count: number; paise: number }[];
  byMonth: { key: string; paise: number; count: number }[];
  byCategory: { category: string; paise: number; count: number }[];
};

function outstandingOf(row: MoneyRow): number {
  if (row.status === 'REJECTED') return 0;
  return Math.max(0, row.amountPaise - row.reimbursedPaise);
}

export function expenseMonth(row: Pick<MoneyRow, 'purchaseDate' | 'submittedAt'>): string {
  return (row.purchaseDate || row.submittedAt).slice(0, 7);
}

export function currentMonthKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function summarize(rows: MoneyRow[], now = new Date()): MoneySummary {
  const active = rows.filter((row) => row.status !== 'REJECTED');
  const spentPaise = active.reduce((sum, row) => sum + row.amountPaise, 0);
  const reimbursedPaise = active.reduce((sum, row) => sum + Math.max(0, row.reimbursedPaise), 0);
  const outstandingPaise = active.reduce((sum, row) => sum + outstandingOf(row), 0);
  const pending = rows.filter((row) => row.status === 'PENDING_REVIEW');
  const reviewing = rows.filter((row) => row.status === 'IN_REVIEW');
  const needs = rows.filter((row) => row.status === 'NEEDS_INFORMATION');
  const reimbursed = rows.filter((row) => row.status === 'REIMBURSED');
  const awaiting = rows.filter((row) =>
    row.status === 'PENDING_REVIEW' || row.status === 'IN_REVIEW' || row.status === 'NEEDS_INFORMATION',
  );

  const statusOrder = ['PENDING_REVIEW', 'IN_REVIEW', 'NEEDS_INFORMATION', 'REIMBURSED', 'REJECTED'];
  const byStatus = statusOrder.map((status) => {
    const matching = rows.filter((row) => row.status === status);
    return {
      status,
      count: matching.length,
      paise: matching.reduce((sum, row) => sum + row.amountPaise, 0),
    };
  });

  const monthKeys: string[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    monthKeys.push(key);
  }
  const byMonth = monthKeys.map((key) => {
    const matching = active.filter((row) => expenseMonth(row) === key);
    return {
      key,
      count: matching.length,
      paise: matching.reduce((sum, row) => sum + row.amountPaise, 0),
    };
  });

  const categories = new Map<string, { paise: number; count: number }>();
  for (const row of active) {
    const name = row.category.trim() || 'Uncategorised';
    const current = categories.get(name) ?? { paise: 0, count: 0 };
    current.paise += row.amountPaise;
    current.count += 1;
    categories.set(name, current);
  }
  const byCategory = [...categories.entries()]
    .map(([category, value]) => ({ category, ...value }))
    .sort((a, b) => b.paise - a.paise);

  return {
    submittedCount: rows.length,
    activeCount: active.length,
    rejectedCount: rows.length - active.length,
    spentPaise,
    reimbursedPaise,
    outstandingPaise,
    pendingReviewCount: pending.length,
    pendingReviewPaise: pending.reduce((sum, row) => sum + outstandingOf(row), 0),
    inReviewCount: reviewing.length,
    inReviewPaise: reviewing.reduce((sum, row) => sum + outstandingOf(row), 0),
    needsInfoCount: needs.length,
    reimbursedCount: reimbursed.length,
    awaitingCount: awaiting.length,
    reimbursedCountPercent: percent(reimbursed.length, active.length),
    awaitingCountPercent: percent(awaiting.length, active.length),
    reimbursedAmountPercent: percent(reimbursedPaise, spentPaise),
    byStatus,
    byMonth,
    byCategory,
  };
}
