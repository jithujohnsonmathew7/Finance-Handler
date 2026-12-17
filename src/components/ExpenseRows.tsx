import { Link } from 'react-router-dom';
import { formatDate } from '../domain/format';
import { formatINR } from '../domain/money';
import type { ExpenseListItem } from '../domain/types';
import { StatusBadge } from './ui';

export function isPartial(item: Pick<ExpenseListItem, 'status' | 'amountPaise' | 'reimbursedPaise'>): boolean {
  return item.status === 'REIMBURSED' && item.reimbursedPaise > 0 && item.reimbursedPaise < item.amountPaise;
}

export function ExpenseRows({ instituteId, items }: { instituteId: string; items: ExpenseListItem[] }) {
  return (
    <div className="stack">
      {items.map((item) => (
        <Link key={item.fileId} className="expense" to={`/i/${instituteId}/expenses/${item.fileId}`}>
          <strong>{item.purpose || item.expenseNumber}</strong>
          <span className="money">{formatINR(item.amountPaise)}</span>
          <div className="meta">
            {item.expenseNumber} · Bill {item.billNumber || '—'} · {formatDate(item.purchaseDate)} · {item.submitterName}
          </div>
          <StatusBadge status={item.status} partial={isPartial(item)} />
        </Link>
      ))}
    </div>
  );
}
