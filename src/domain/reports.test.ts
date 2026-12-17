import { describe, expect, it } from 'vitest';
import { expenseAppProperties, listItemFromProperties } from './props';
import { matchesReport, reportSheets } from './reports';
import type { ExpenseListItem, ExpenseRecord } from './types';
import { toCsv } from '../lib/csv';
import { crc32, workbookBytes, zipStore } from '../lib/xlsx';
import { decideImageTreatment, fittedSize } from './imagePlan';
import { createExpenseNumber, parseDriveFolderId } from './ids';

function item(overrides: Partial<ExpenseListItem> = {}): ExpenseListItem {
  return {
    fileId: 'f1',
    expenseNumber: 'EXP-1',
    amountPaise: 10000,
    reimbursedPaise: 0,
    status: 'PENDING_REVIEW',
    purpose: 'Tea',
    billNumber: '1',
    purchaseDate: '2026-03-02',
    submittedAt: '2026-03-04T00:00:00.000Z',
    category: 'Food',
    vendorName: 'Cafe',
    submitterName: 'Ana',
    submitterEmail: 'ana@example.com',
    paymentMethod: '',
    reimbursementDate: '',
    transactionReference: '',
    ...overrides,
  };
}

describe('reports', () => {
  it('filters by year, month, and outstanding balance', () => {
    const pending = item();
    const paid = item({
      fileId: 'f2',
      status: 'REIMBURSED',
      reimbursedPaise: 10000,
      purchaseDate: '2026-03-20',
    });
    const partial = item({
      fileId: 'f3',
      status: 'REIMBURSED',
      amountPaise: 5000,
      reimbursedPaise: 2000,
      purchaseDate: '2026-04-01',
    });
    const query = { year: 2026, month: 3, scope: 'outstanding' as const, basis: 'purchase' as const };
    expect(matchesReport(pending, query)).toBe(true);
    expect(matchesReport(paid, query)).toBe(false);
    expect(matchesReport(partial, query)).toBe(false);
    expect(matchesReport(partial, { ...query, month: 4 })).toBe(true);
    const sheets = reportSheets({
      instituteName: 'Parish',
      periodLabel: '2026',
      query: { year: 2026, month: null, scope: 'all', basis: 'purchase' },
      generatedAt: 'now',
      generatedBy: 'Ada',
      expenses: [pending, paid],
    });
    expect(sheets[0].rows[0]).toEqual(['Institute', 'Parish']);
    expect(sheets[1].rows).toHaveLength(3);
  });
});

describe('drive properties', () => {
  it('round-trips the fields needed for a list', () => {
    const record = {
      status: 'PENDING_REVIEW',
      amountPaise: 2500,
      reimbursement: null,
      submittedBy: { email: 'a@example.com', name: 'Ana' },
      purpose: 'Milk',
      billNumber: 'B1',
      purchaseDate: '2026-01-02',
      submittedAt: '2026-01-03T00:00:00.000Z',
      category: 'Food',
      expenseNumber: 'EXP-20260102-23456',
      vendorName: 'Store',
    } as ExpenseRecord;
    const parsed = listItemFromProperties('file', expenseAppProperties(record));
    expect(parsed).toMatchObject({
      fileId: 'file',
      amountPaise: 2500,
      submitterEmail: 'a@example.com',
      expenseNumber: 'EXP-20260102-23456',
    });
  });
});

describe('images and ids', () => {
  it('does not enlarge images and keeps modest PNGs lossless', () => {
    expect(fittedSize(1000, 500)).toEqual({ width: 1000, height: 500 });
    expect(fittedSize(5200, 2600)).toEqual({ width: 2600, height: 1300 });
    expect(decideImageTreatment({ mimeType: 'image/png', byteSize: 400000, width: 1200, height: 800 }).action).toBe('keep');
    expect(decideImageTreatment({ mimeType: 'image/jpeg', byteSize: 4_000_000, width: 4000, height: 3000 }).action).toBe('jpeg');
  });

  it('parses drive folder links and builds expense numbers', () => {
    expect(parseDriveFolderId('https://drive.google.com/drive/folders/abcDEF1234567890?usp=sharing')).toBe('abcDEF1234567890');
    expect(parseDriveFolderId('abcDEF1234567890')).toBe('abcDEF1234567890');
    expect(createExpenseNumber(new Date(2026, 11, 16))).toMatch(/^EXP-20261216-[2-9A-HJKMNP-Z]{5}$/);
  });
});

describe('workbook', () => {
  it('builds a zip Excel can open', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const zipped = zipStore([{ name: 'hello.txt', data: new TextEncoder().encode('hello & co') }]);
    expect(String.fromCharCode(zipped[0], zipped[1])).toBe('PK');
    const bytes = workbookBytes([{ name: 'Summary', rows: [['Institute', 'St Mary'], ['Amount', { n: 12.5, format: 'money' }]] }]);
    const xml = new TextDecoder().decode(bytes);
    expect(xml).toContain('St Mary');
    expect(xml).toContain('s="1"');
    const csv = toCsv([['Name', 'A "quote"'], ['Line', 'a,b']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"A ""quote"""');
  });
});
