import { describe, expect, it } from 'vitest';
import { visibleTo } from './InstituteState';
import type { ExpenseListItem } from '../domain/types';

const rows: ExpenseListItem[] = [
  {
    fileId: '1',
    expenseNumber: 'FH-1',
    amountPaise: 10000,
    reimbursedPaise: 0,
    status: 'PENDING_REVIEW',
    purpose: 'Travel',
    billNumber: 'B1',
    purchaseDate: '2026-12-10',
    submittedAt: '2026-12-10T10:00:00.000Z',
    category: 'Travel',
    vendorName: 'Metro',
    submitterName: 'Asha',
    submitterEmail: 'Asha@example.com',
    paymentMethod: '',
    reimbursementDate: '',
    transactionReference: '',
  },
  {
    fileId: '2',
    expenseNumber: 'FH-2',
    amountPaise: 20000,
    reimbursedPaise: 0,
    status: 'IN_REVIEW',
    purpose: 'Lunch',
    billNumber: 'B2',
    purchaseDate: '2026-12-11',
    submittedAt: '2026-12-11T10:00:00.000Z',
    category: 'Food',
    vendorName: 'Cafe',
    submitterName: 'Binu',
    submitterEmail: 'binu@example.com',
    paymentMethod: '',
    reimbursementDate: '',
    transactionReference: '',
  },
];

describe('visibleTo', () => {
  it('shows a member only the expenses they raised', () => {
    expect(visibleTo({ email: 'asha@example.com', name: 'Asha', role: 'USER' }, rows).map((row) => row.expenseNumber)).toEqual(['FH-1']);
  });

  it('shows every expense to admin, finance head, and accounts', () => {
    expect(visibleTo({ email: 'admin@example.com', name: 'Ada', role: 'ADMIN' }, rows)).toHaveLength(2);
    expect(visibleTo({ email: 'fin@example.com', name: 'Fin', role: 'FINANCE_HEAD' }, rows)).toHaveLength(2);
    expect(visibleTo({ email: 'accounts@example.com', name: 'Accounts', role: 'ACCOUNTS' }, rows)).toHaveLength(2);
  });
});
