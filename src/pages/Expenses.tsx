import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExpenseRows } from '../components/ExpenseRows';
import { Empty, Title } from '../components/ui';
import { formatINR } from '../domain/money';
import { parseRupeesToPaise } from '../domain/money';
import { canSubmit, canViewAll } from '../domain/permissions';
import { EXPENSE_STATUSES, STATUS_LABEL, type ExpenseStatus } from '../domain/types';
import { useInstitute, visibleTo } from '../institute/InstituteState';

const TABS: { id: ExpenseStatus | 'ALL'; label: string }[] = [
  { id: 'PENDING_REVIEW', label: 'Pending review' },
  { id: 'IN_REVIEW', label: 'In review' },
  { id: 'REIMBURSED', label: 'Reimbursed' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'NEEDS_INFORMATION', label: 'Needs information' },
  { id: 'ALL', label: 'All' },
];

export function Expenses() {
  const { loaded, actor, expenses } = useInstitute();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') || (canViewAll(actor.role) ? 'PENDING_REVIEW' : 'ALL')) as ExpenseStatus | 'ALL';
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [person, setPerson] = useState('');
  const mine = visibleTo(actor, expenses);
  const people = useMemo(() => {
    const map = new Map<string, string>();
    mine.forEach((item) => map.set(item.submitterEmail, item.submitterName || item.submitterEmail));
    return [...map.entries()];
  }, [mine]);
  const min = minAmount ? parseRupeesToPaise(minAmount) : null;
  const max = maxAmount ? parseRupeesToPaise(maxAmount) : null;
  const filtered = mine.filter((item) => {
    if (status !== 'ALL' && item.status !== status) return false;
    if (category && item.category !== category) return false;
    if (person && item.submitterEmail !== person) return false;
    if (from && item.purchaseDate < from) return false;
    if (to && item.purchaseDate > to) return false;
    if (min && 'paise' in min && item.amountPaise < min.paise) return false;
    if (max && 'paise' in max && item.amountPaise > max.paise) return false;
    const haystack = `${item.expenseNumber} ${item.purpose} ${item.billNumber} ${item.submitterName} ${item.submitterEmail}`.toLowerCase();
    return haystack.includes(text.trim().toLowerCase());
  });
  const total = filtered.reduce((sum, item) => sum + item.amountPaise, 0);

  return (
    <>
      <Title>Expenses</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">{canViewAll(actor.role) ? 'Everyone in the institute' : 'Only your submissions'}</p>
          <h1>Expenses</h1>
        </div>
        {canSubmit(actor.role, true) ? <Link className="btn" to={`/i/${loaded.folderId}/expenses/new`}>Add expense</Link> : null}
      </div>
      <div className="tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={status === tab.id ? 'on' : ''}
            onClick={() => setParams(tab.id === 'ALL' ? {} : { status: tab.id })}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="filters">
        <input className="grow" value={text} onChange={(event) => setText(event.target.value)} placeholder="Search purpose, bill, person, or expense ID" aria-label="Search expenses" />
        <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {loaded.config.categories.map((item) => <option key={item}>{item}</option>)}
        </select>
        {canViewAll(actor.role) ? (
          <select value={person} onChange={(event) => setPerson(event.target.value)} aria-label="Person">
            <option value="">All people</option>
            {people.map(([email, name]) => <option key={email} value={email}>{name}</option>)}
          </select>
        ) : null}
        <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="From date" />
        <input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="To date" />
        <input value={minAmount} onChange={(event) => setMinAmount(event.target.value)} placeholder="Min ₹" aria-label="Minimum amount" inputMode="decimal" />
        <input value={maxAmount} onChange={(event) => setMaxAmount(event.target.value)} placeholder="Max ₹" aria-label="Maximum amount" inputMode="decimal" />
      </div>
      {min && 'error' in min ? <p className="error">{min.error}</p> : null}
      {max && 'error' in max ? <p className="error">{max.error}</p> : null}
      <p className="fine">{filtered.length} shown · {formatINR(total)} before rejected-expense adjustments · {status === 'ALL' ? 'All statuses' : STATUS_LABEL[status]}</p>
      {filtered.length === 0 ? <Empty title="Nothing in this list">Try another status, or submit an expense.</Empty> : (
        <ExpenseRows instituteId={loaded.folderId} items={filtered} />
      )}
      <p className="fine">Statuses: {EXPENSE_STATUSES.map((item) => STATUS_LABEL[item]).join(', ')}.</p>
    </>
  );
}
