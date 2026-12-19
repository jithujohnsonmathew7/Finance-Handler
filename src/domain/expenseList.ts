import { parseRupeesToPaise } from './money';
import { EXPENSE_STATUSES, type ExpenseListItem, type ExpenseStatus } from './types';

export const EXPENSE_SORTS = [
  { id: 'submitted_desc', label: 'Newest submitted' },
  { id: 'submitted_asc', label: 'Oldest submitted' },
  { id: 'purchase_desc', label: 'Newest purchase date' },
  { id: 'purchase_asc', label: 'Oldest purchase date' },
  { id: 'amount_desc', label: 'Amount: high to low' },
  { id: 'amount_asc', label: 'Amount: low to high' },
  { id: 'person_asc', label: 'Person A to Z' },
  { id: 'status', label: 'Status' },
] as const;

export type ExpenseSort = (typeof EXPENSE_SORTS)[number]['id'];

export type ExpenseListFilters = {
  status: ExpenseStatus | 'ALL';
  text: string;
  category: string;
  person: string;
  from: string;
  to: string;
  amount: string;
};

const STATUS_ORDER = new Map(EXPENSE_STATUSES.map((status, index) => [status, index]));

export function amountFilterError(filters: Pick<ExpenseListFilters, 'amount'>): string {
  const amount = filters.amount ? parseRupeesToPaise(filters.amount) : null;
  if (amount && 'error' in amount) return amount.error;
  return '';
}

export function filterExpenses(items: ExpenseListItem[], filters: ExpenseListFilters): ExpenseListItem[] {
  const amount = filters.amount ? parseRupeesToPaise(filters.amount) : null;
  const query = filters.text.trim().toLowerCase();
  return items.filter((item) => {
    if (filters.status !== 'ALL' && item.status !== filters.status) return false;
    if (filters.category && item.category !== filters.category) return false;
    if (filters.person && item.submitterEmail.toLowerCase() !== filters.person.toLowerCase()) return false;
    if (filters.from && item.purchaseDate < filters.from) return false;
    if (filters.to && item.purchaseDate > filters.to) return false;
    if (amount && 'paise' in amount && item.amountPaise !== amount.paise) return false;
    if (!query) return true;
    const haystack = `${item.expenseNumber} ${item.purpose} ${item.billNumber} ${item.submitterName} ${item.submitterEmail} ${item.vendorName} ${item.category}`.toLowerCase();
    return haystack.includes(query);
  });
}

export function expensePeople(
  members: { email: string; name: string }[],
  expenses: { submitterEmail: string; submitterName: string }[],
): [string, string][] {
  const people = new Map<string, string>();
  for (const member of members) {
    const email = member.email.trim().toLowerCase();
    if (email) people.set(email, member.name || member.email);
  }
  for (const item of expenses) {
    const email = item.submitterEmail.trim().toLowerCase();
    if (email && !people.has(email)) people.set(email, item.submitterName || item.submitterEmail);
  }
  return [...people.entries()].sort((left, right) => left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]));
}

export function sortExpenses(items: ExpenseListItem[], sort: ExpenseSort): ExpenseListItem[] {
  const sorted = [...items];
  sorted.sort((left, right) => {
    if (sort === 'submitted_asc') return left.submittedAt.localeCompare(right.submittedAt) || left.expenseNumber.localeCompare(right.expenseNumber);
    if (sort === 'purchase_desc') return right.purchaseDate.localeCompare(left.purchaseDate) || right.submittedAt.localeCompare(left.submittedAt);
    if (sort === 'purchase_asc') return left.purchaseDate.localeCompare(right.purchaseDate) || left.submittedAt.localeCompare(right.submittedAt);
    if (sort === 'amount_desc') return right.amountPaise - left.amountPaise || right.submittedAt.localeCompare(left.submittedAt);
    if (sort === 'amount_asc') return left.amountPaise - right.amountPaise || left.submittedAt.localeCompare(right.submittedAt);
    if (sort === 'person_asc') {
      return left.submitterName.localeCompare(right.submitterName) || left.submitterEmail.localeCompare(right.submitterEmail) || right.submittedAt.localeCompare(left.submittedAt);
    }
    if (sort === 'status') {
      return (STATUS_ORDER.get(left.status) ?? 99) - (STATUS_ORDER.get(right.status) ?? 99) || right.submittedAt.localeCompare(left.submittedAt);
    }
    return right.submittedAt.localeCompare(left.submittedAt) || right.expenseNumber.localeCompare(left.expenseNumber);
  });
  return sorted;
}
