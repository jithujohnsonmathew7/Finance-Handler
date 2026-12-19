import { describe, expect, it } from 'vitest';
import { amountFilterError, expensePeople, filterExpenses, sortExpenses, type ExpenseListFilters } from './expenseList';
import type { ExpenseListItem } from './types';

function item(partial: Partial<ExpenseListItem> & Pick<ExpenseListItem, 'fileId' | 'expenseNumber'>): ExpenseListItem {
  return {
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
    submitterEmail: 'asha@example.com',
    paymentMethod: '',
    reimbursementDate: '',
    transactionReference: '',
    ...partial,
  };
}

const rows = [
  item({ fileId: '1', expenseNumber: 'FH-1', amountPaise: 50000, purchaseDate: '2026-12-02', submittedAt: '2026-12-03T08:00:00.000Z', submitterName: 'Binu', submitterEmail: 'binu@example.com', status: 'REIMBURSED', category: 'Food', purpose: 'Lunch' }),
  item({ fileId: '2', expenseNumber: 'FH-2', amountPaise: 12000, purchaseDate: '2026-12-18', submittedAt: '2026-12-18T09:00:00.000Z', status: 'PENDING_REVIEW' }),
  item({ fileId: '3', expenseNumber: 'FH-3', amountPaise: 80000, purchaseDate: '2026-11-20', submittedAt: '2026-11-21T09:00:00.000Z', submitterName: 'Chitra', submitterEmail: 'chitra@example.com', status: 'IN_REVIEW', category: 'Supplies', purpose: 'Printer ink', vendorName: 'Office Mart' }),
];

const all: ExpenseListFilters = {
  status: 'ALL',
  text: '',
  category: '',
  person: '',
  from: '',
  to: '',
  amount: '',
};

describe('filterExpenses', () => {
  it('keeps every status when the list is set to all', () => {
    expect(filterExpenses(rows, all).map((row) => row.expenseNumber)).toEqual(['FH-1', 'FH-2', 'FH-3']);
  });

  it('filters by status, person, category, date, amount, and search text', () => {
    expect(filterExpenses(rows, { ...all, status: 'IN_REVIEW' }).map((row) => row.expenseNumber)).toEqual(['FH-3']);
    expect(filterExpenses(rows, { ...all, person: 'binu@example.com' }).map((row) => row.expenseNumber)).toEqual(['FH-1']);
    expect(filterExpenses(rows, { ...all, person: 'BINU@example.com' }).map((row) => row.expenseNumber)).toEqual(['FH-1']);
    expect(filterExpenses(rows, { ...all, category: 'Travel' }).map((row) => row.expenseNumber)).toEqual(['FH-2']);
    expect(filterExpenses(rows, { ...all, from: '2026-12-01', to: '2026-12-31' }).map((row) => row.expenseNumber)).toEqual(['FH-1', 'FH-2']);
    expect(filterExpenses(rows, { ...all, amount: '500' }).map((row) => row.expenseNumber)).toEqual(['FH-1']);
    expect(filterExpenses(rows, { ...all, amount: '120.00' }).map((row) => row.expenseNumber)).toEqual(['FH-2']);
    expect(amountFilterError({ amount: 'abc' })).toBe('Use a positive amount with at most 2 decimal places.');
    expect(filterExpenses(rows, { ...all, text: 'office mart' }).map((row) => row.expenseNumber)).toEqual(['FH-3']);
  });
});

describe('expensePeople', () => {
  it('lists each institute user and any submitter who is no longer on the list', () => {
    expect(expensePeople(
      [
        { email: 'Chitra@example.com', name: 'Chitra' },
        { email: 'asha@example.com', name: 'Asha' },
      ],
      rows,
    )).toEqual([
      ['asha@example.com', 'Asha'],
      ['binu@example.com', 'Binu'],
      ['chitra@example.com', 'Chitra'],
    ]);
  });
});

describe('sortExpenses', () => {
  it('sorts by submitted date, amount, person, and status', () => {
    expect(sortExpenses(rows, 'submitted_desc').map((row) => row.expenseNumber)).toEqual(['FH-2', 'FH-1', 'FH-3']);
    expect(sortExpenses(rows, 'amount_desc').map((row) => row.expenseNumber)).toEqual(['FH-3', 'FH-1', 'FH-2']);
    expect(sortExpenses(rows, 'person_asc').map((row) => row.expenseNumber)).toEqual(['FH-2', 'FH-1', 'FH-3']);
    expect(sortExpenses(rows, 'status').map((row) => row.expenseNumber)).toEqual(['FH-2', 'FH-3', 'FH-1']);
  });
});
