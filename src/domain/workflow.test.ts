import { describe, expect, it } from 'vitest';
import { actionsFor, applyAction, DomainError, validateAttachment, validateNewExpense, visibleMessages } from './workflow';
import type { Actor, ExpenseRecord } from './types';

const now = '2026-12-16T12:00:00.000Z';
const today = '2026-12-16';

function actor(role: Actor['role'], email = 'finance@example.com'): Actor {
  return { role, email, name: role === 'USER' ? 'Member' : 'Finance' };
}

function expense(overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    schemaVersion: 1,
    expenseNumber: 'EXP-20261216-ABCDE',
    instituteId: 'folder',
    submittedBy: { email: 'member@example.com', name: 'Member' },
    amountPaise: 125000,
    purpose: 'Printer paper',
    billNumber: 'B-19',
    purchaseDate: '2026-12-10',
    vendorName: 'Shop',
    category: 'Supplies',
    notes: '',
    status: 'PENDING_REVIEW',
    submittedAt: now,
    updatedAt: now,
    version: 1,
    attachment: {
      driveFileId: 'file',
      originalFileName: 'bill.jpg',
      storedFileName: 'bill.jpg',
      mimeType: 'image/jpeg',
      originalBytes: 1000,
      storedBytes: 800,
      compressed: true,
      compressionNote: 'Saved as JPEG at quality 91. This is lossy compression; it is not lossless.',
      originalDriveFileId: null,
    },
    review: { startedByEmail: null, startedByName: null, startedAt: null },
    reimbursement: null,
    messages: [],
    history: [],
    resubmittedFrom: null,
    ...overrides,
  };
}

describe('expense workflow', () => {
  it('requires an explicit review before reimbursement', () => {
    expect(() => applyAction(expense(), { type: 'reimburse', amountPaise: 125000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, actor('FINANCE_HEAD'), now, today)).toThrow(DomainError);
    const reviewing = applyAction(expense(), { type: 'start_review' }, actor('FINANCE_HEAD'), now, today);
    expect(reviewing.status).toBe('IN_REVIEW');
    expect(reviewing.review.startedByEmail).toBe('finance@example.com');
    const paid = applyAction(reviewing, { type: 'reimburse', amountPaise: 100000, date: today, method: 'UPI', transactionReference: 'UTR123', remarks: '' }, actor('FINANCE_HEAD'), now, today);
    expect(paid.status).toBe('REIMBURSED');
    expect(paid.reimbursement?.amountPaise).toBe(100000);
    expect(() => applyAction(paid, { type: 'reimburse', amountPaise: 25000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, actor('FINANCE_HEAD'), now, today)).toThrow(/already has a reimbursement/);
  });

  it('stops a second finance head from paying an expense someone else is reviewing', () => {
    const reviewing = applyAction(expense(), { type: 'start_review' }, actor('FINANCE_HEAD', 'a@example.com'), now, today);
    const other = actor('FINANCE_HEAD', 'b@example.com');
    expect(() => applyAction(reviewing, { type: 'reimburse', amountPaise: 125000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, other, now, today)).toThrow(DomainError);
    const taken = applyAction(reviewing, { type: 'take_over' }, other, now, today);
    expect(taken.review.startedByEmail).toBe('b@example.com');
    expect(taken.history.at(-1)?.remarks).toContain('Finance');
  });

  it('rejects with a reason the member can see, and hides internal notes', () => {
    const rejected = applyAction(expense(), { type: 'reject', reason: 'The bill is unreadable.' }, actor('ADMIN'), now, today);
    expect(rejected.status).toBe('REJECTED');
    const noted = applyAction(rejected, { type: 'add_internal_note', message: 'Asked the shop for a clearer copy.' }, actor('ADMIN'), now, today);
    expect(visibleMessages(noted, 'USER').map((message) => message.text)).toEqual(['The bill is unreadable.']);
    expect(visibleMessages(noted, 'FINANCE_HEAD')).toHaveLength(2);
  });

  it('sends an information request back to pending when the member replies', () => {
    const asked = applyAction(expense(), { type: 'request_info', message: 'Which event was this for?' }, actor('FINANCE_HEAD'), now, today);
    expect(asked.status).toBe('NEEDS_INFORMATION');
    const replied = applyAction(asked, { type: 'provide_info', message: 'Sunday school picnic.' }, actor('USER', 'member@example.com'), now, today);
    expect(replied.status).toBe('PENDING_REVIEW');
    expect(replied.review.startedByEmail).toBeNull();
  });

  it('lets accounts record a payment only after review has started', () => {
    const accounts = actor('ACCOUNTS', 'accounts@example.com');
    expect(actionsFor(expense(), accounts)).toEqual([]);
    expect(() => applyAction(expense(), { type: 'reimburse', amountPaise: 125000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, accounts, now, today)).toThrow(DomainError);
    expect(() => applyAction(expense(), { type: 'start_review' }, accounts, now, today)).toThrow(DomainError);
    const reviewing = applyAction(expense(), { type: 'start_review' }, actor('FINANCE_HEAD', 'a@example.com'), now, today);
    expect(actionsFor(reviewing, accounts)).toEqual(['reimburse']);
    const paid = applyAction(reviewing, { type: 'reimburse', amountPaise: 125000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, accounts, now, today);
    expect(paid.status).toBe('REIMBURSED');
    expect(paid.reimbursement?.byEmail).toBe('accounts@example.com');
    const noted = applyAction(reviewing, { type: 'add_internal_note', message: 'Checked the bill.' }, actor('FINANCE_HEAD'), now, today);
    expect(visibleMessages(noted, 'ACCOUNTS')).toHaveLength(1);
  });

  it('requires a reference for UPI and refuses future payment dates', () => {
    const reviewing = applyAction(expense(), { type: 'start_review' }, actor('FINANCE_HEAD'), now, today);
    expect(() => applyAction(reviewing, { type: 'reimburse', amountPaise: 125000, date: today, method: 'UPI', transactionReference: '', remarks: '' }, actor('FINANCE_HEAD'), now, today)).toThrow(/reference/);
    expect(() => applyAction(reviewing, { type: 'reimburse', amountPaise: 125000, date: '2026-12-20', method: 'CASH', transactionReference: '', remarks: '' }, actor('FINANCE_HEAD'), now, today)).toThrow(/future/);
    expect(() => applyAction(reviewing, { type: 'reimburse', amountPaise: 200000, date: today, method: 'CASH', transactionReference: '', remarks: '' }, actor('FINANCE_HEAD'), now, today)).toThrow(/more than the expense/);
  });
});

describe('submission validation', () => {
  it('blocks an incomplete expense', () => {
    const result = validateNewExpense({
      amountRaw: '',
      purpose: 'Hi',
      billNumber: '',
      purchaseDate: '2026-12-20',
      vendorName: '',
      category: 'Unknown',
      notes: '',
      categories: ['Food'],
      today,
      hasFile: false,
    });
    expect(result).toHaveProperty('errors');
    if ('errors' in result) {
      expect(result.errors.amount).toBeTruthy();
      expect(result.errors.file).toBeTruthy();
      expect(result.errors.purchaseDate).toMatch(/future/);
    }
  });

  it('accepts jpg, png, and pdf and rejects other files', () => {
    expect(validateAttachment({ name: 'bill.JPG', type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(validateAttachment({ name: 'bill.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(validateAttachment({ name: 'bill.gif', type: 'image/gif', size: 1000 })).toMatch(/JPG/);
    expect(validateAttachment({ name: 'bill.pdf', type: 'application/pdf', size: 21 * 1024 * 1024 })).toMatch(/20 MB/);
  });
});
