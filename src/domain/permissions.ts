import type { Actor, AppRole, ExpenseRecord, InstituteConfig, Member, MemberRole } from './types';

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isFinance(role: AppRole): boolean {
  return role === 'ADMIN' || role === 'FINANCE_HEAD';
}

export function isAccounts(role: AppRole): boolean {
  return role === 'ACCOUNTS';
}

export function resolveRole(
  email: string,
  config: InstituteConfig,
  platformAdmins: string[],
): AppRole {
  const normalised = normaliseEmail(email);
  if (platformAdmins.map(normaliseEmail).includes(normalised)) return 'ADMIN';
  const member = config.members.find((item) => normaliseEmail(item.email) === normalised);
  if (member?.status === 'inactive') return 'BLOCKED';
  if (!member) return 'USER';
  return member.role;
}

export function canViewAll(role: AppRole): boolean {
  return isFinance(role) || isAccounts(role);
}

export function canSubmit(role: AppRole, instituteActive: boolean): boolean {
  return instituteActive && role !== 'BLOCKED' && role !== 'ACCOUNTS';
}

export function canReview(role: AppRole): boolean {
  return isFinance(role);
}

export function canManageInstitute(role: AppRole): boolean {
  return role === 'ADMIN';
}

export function canExport(role: AppRole): boolean {
  return canViewAll(role);
}

export function canSaveReports(role: AppRole): boolean {
  return isFinance(role);
}

export function canViewExpense(actor: Actor, expense: Pick<ExpenseRecord, 'submittedBy'>): boolean {
  if (actor.role === 'BLOCKED') return false;
  if (canViewAll(actor.role)) return true;
  return normaliseEmail(actor.email) === normaliseEmail(expense.submittedBy.email);
}

export function canEditExpense(
  actor: Actor,
  expense: Pick<ExpenseRecord, 'submittedBy' | 'status'>,
  instituteActive: boolean,
): boolean {
  if (!instituteActive || actor.role === 'BLOCKED') return false;
  if (normaliseEmail(actor.email) !== normaliseEmail(expense.submittedBy.email)) return false;
  return expense.status === 'PENDING_REVIEW' || expense.status === 'NEEDS_INFORMATION';
}

export function activeAdmins(members: Member[]): Member[] {
  return members.filter((member) => member.role === 'ADMIN' && member.status === 'active');
}

export function assertMemberChange(
  members: Member[],
  targetEmail: string,
  next: { role?: MemberRole; status?: 'active' | 'inactive' } | 'remove',
): string | null {
  const email = normaliseEmail(targetEmail);
  const current = members.find((member) => normaliseEmail(member.email) === email);
  if (!current) return 'That person is not on the institute list.';
  const nextMembers = members.map((member) => {
    if (normaliseEmail(member.email) !== email) return member;
    if (next === 'remove') return { ...member, status: 'inactive' as const };
    return {
      ...member,
      role: next.role ?? member.role,
      status: next.status ?? member.status,
    };
  });
  if (activeAdmins(nextMembers).length === 0) {
    return 'Keep at least one active institute admin.';
  }
  return null;
}
