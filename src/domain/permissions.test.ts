import { describe, expect, it } from 'vitest';
import { assertMemberChange, canEditExpense, canExport, canSaveReports, canSubmit, canViewAll, canViewExpense, resolveRole } from './permissions';
import { DEFAULT_CATEGORIES, type InstituteConfig } from './types';

const config: InstituteConfig = {
  schemaVersion: 1,
  name: 'Parish',
  address: '',
  contactEmail: '',
  currency: 'INR',
  status: 'active',
  createdAt: '',
  updatedAt: '',
  categories: DEFAULT_CATEGORIES,
  retainOriginals: true,
  logoFileId: null,
  folders: { expenses: 'e', receipts: 'r', reports: 'p', notifications: 'n', audit: 'a' },
  members: [
    { email: 'Admin@Example.com', name: 'Ada', role: 'ADMIN', status: 'active', addedAt: '' },
    { email: 'finance@example.com', name: 'Fin', role: 'FINANCE_HEAD', status: 'active', addedAt: '' },
    { email: 'accounts@example.com', name: 'Accounts', role: 'ACCOUNTS', status: 'active', addedAt: '' },
    { email: 'old@example.com', name: 'Old', role: 'USER', status: 'inactive', addedAt: '' },
  ],
};

describe('roles', () => {
  it('resolves institute roles and platform admins', () => {
    expect(resolveRole('admin@example.com', config, [])).toBe('ADMIN');
    expect(resolveRole('finance@example.com', config, [])).toBe('FINANCE_HEAD');
    expect(resolveRole('accounts@example.com', config, [])).toBe('ACCOUNTS');
    expect(resolveRole('guest@example.com', config, [])).toBe('USER');
    expect(resolveRole('old@example.com', config, [])).toBe('BLOCKED');
    expect(resolveRole('owner@example.com', config, ['owner@example.com'])).toBe('ADMIN');
  });

  it('keeps the last admin', () => {
    expect(assertMemberChange(config.members, 'admin@example.com', { role: 'USER' })).toMatch(/at least one/);
    expect(assertMemberChange(config.members, 'admin@example.com', 'remove')).toMatch(/at least one/);
    expect(assertMemberChange(config.members, 'finance@example.com', 'remove')).toBeNull();
  });

  it('lets admin, finance head, and accounts see every expense', () => {
    expect(canViewAll('ADMIN')).toBe(true);
    expect(canViewAll('FINANCE_HEAD')).toBe(true);
    expect(canViewAll('ACCOUNTS')).toBe(true);
    expect(canViewAll('USER')).toBe(false);
    expect(canViewAll('BLOCKED')).toBe(false);
  });

  it('lets members see only their own expenses', () => {
    const expense = { submittedBy: { email: 'member@example.com', name: 'Member' } };
    expect(canViewExpense({ email: 'member@example.com', name: 'Member', role: 'USER' }, expense)).toBe(true);
    expect(canViewExpense({ email: 'other@example.com', name: 'Other', role: 'USER' }, expense)).toBe(false);
    expect(canViewExpense({ email: 'finance@example.com', name: 'Fin', role: 'FINANCE_HEAD' }, expense)).toBe(true);
    expect(canViewExpense({ email: 'accounts@example.com', name: 'Accounts', role: 'ACCOUNTS' }, expense)).toBe(true);
  });

  it('lets accounts view and download, and keeps them from submitting or saving reports', () => {
    expect(canExport('ACCOUNTS')).toBe(true);
    expect(canSaveReports('ACCOUNTS')).toBe(false);
    expect(canSaveReports('FINANCE_HEAD')).toBe(true);
    expect(canSubmit('ACCOUNTS', true)).toBe(false);
    expect(canSubmit('USER', true)).toBe(true);
  });

  it('lets the submitter edit only while the expense is still open for changes', () => {
    const member = { email: 'member@example.com', name: 'Member', role: 'USER' as const };
    const pending = { submittedBy: { email: 'member@example.com', name: 'Member' }, status: 'PENDING_REVIEW' as const };
    expect(canEditExpense(member, pending, true)).toBe(true);
    expect(canEditExpense(member, { ...pending, status: 'NEEDS_INFORMATION' }, true)).toBe(true);
    expect(canEditExpense(member, { ...pending, status: 'IN_REVIEW' }, true)).toBe(false);
    expect(canEditExpense(member, { ...pending, status: 'REIMBURSED' }, true)).toBe(false);
    expect(canEditExpense({ ...member, email: 'other@example.com' }, pending, true)).toBe(false);
    expect(canEditExpense(member, pending, false)).toBe(false);
  });
});
