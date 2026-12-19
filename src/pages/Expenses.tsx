import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExpenseRows } from '../components/ExpenseRows';
import { Empty, Title } from '../components/ui';
import { amountFilterError, EXPENSE_SORTS, filterExpenses, sortExpenses, type ExpenseSort } from '../domain/expenseList';
import { formatINR } from '../domain/money';
import { canSubmit, canViewAll } from '../domain/permissions';
import { EXPENSE_STATUSES, STATUS_LABEL, type ExpenseStatus } from '../domain/types';
import { useInstitute, visibleTo } from '../institute/InstituteState';

const TABS: { id: ExpenseStatus | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING_REVIEW', label: 'Pending review' },
  { id: 'IN_REVIEW', label: 'In review' },
  { id: 'REIMBURSED', label: 'Reimbursed' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'NEEDS_INFORMATION', label: 'Needs information' },
];

export function Expenses() {
  const { loaded, actor, expenses } = useInstitute();
  const [params, setParams] = useSearchParams();
  const statusParam = params.get('status');
  const status = (TABS.some((tab) => tab.id === statusParam) ? statusParam : 'ALL') as ExpenseStatus | 'ALL';
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [person, setPerson] = useState('');
  const [sort, setSort] = useState<ExpenseSort>('submitted_desc');
  const mine = visibleTo(actor, expenses);
  const people = useMemo(() => {
    const map = new Map<string, string>();
    mine.forEach((item) => map.set(item.submitterEmail, item.submitterName || item.submitterEmail));
    return [...map.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  }, [mine]);
  const filters = { status, text, category, person, from, to, minAmount, maxAmount };
  const amountError = amountFilterError(filters);
  const filtered = sortExpenses(filterExpenses(mine, filters), sort);
  const total = filtered.reduce((sum, item) => sum + item.amountPaise, 0);
  const filtersOn = Boolean(text || category || person || from || to || minAmount || maxAmount || status !== 'ALL' || sort !== 'submitted_desc');

  function clearFilters() {
    setText('');
    setCategory('');
    setFrom('');
    setTo('');
    setMinAmount('');
    setMaxAmount('');
    setPerson('');
    setSort('submitted_desc');
    setParams({});
  }

  return (
    <>
      <Title>Expenses</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">{canViewAll(actor.role) ? 'Everyone in the institute' : 'Only your submissions'}</p>
          <h1>Expenses</h1>
          <p className="lede">Every bill raised in this institute is listed here. Use the filters and sort to narrow the list. Add a new bill from Add expense.</p>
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
        <input className="grow" value={text} onChange={(event) => setText(event.target.value)} placeholder="Search purpose, bill, person, vendor, or expense ID" aria-label="Search expenses" />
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
        <select value={sort} onChange={(event) => setSort(event.target.value as ExpenseSort)} aria-label="Sort expenses">
          {EXPENSE_SORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
        {filtersOn ? <button className="btn quiet" type="button" onClick={clearFilters}>Clear filters</button> : null}
      </div>
      {amountError ? <p className="error">{amountError}</p> : null}
      <p className="fine">{filtered.length} of {mine.length} shown · {formatINR(total)} · {status === 'ALL' ? 'All statuses' : STATUS_LABEL[status]} · {EXPENSE_SORTS.find((item) => item.id === sort)?.label}</p>
      {filtered.length === 0 ? <Empty title="Nothing in this list">{mine.length === 0 ? 'Submit a bill from Add expense.' : 'Try another status, filter, or sort.'}</Empty> : (
        <ExpenseRows instituteId={loaded.folderId} items={filtered} />
      )}
      <p className="fine">Statuses: {EXPENSE_STATUSES.map((item) => STATUS_LABEL[item]).join(', ')}.</p>
    </>
  );
}
