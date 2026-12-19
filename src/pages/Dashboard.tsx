import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CategoryBars, MonthBars, StatusDonut } from '../components/Charts';
import { ExpenseRows } from '../components/ExpenseRows';
import { Empty, Title } from '../components/ui';
import { monthLabel } from '../domain/format';
import { currentMonthKey, expenseMonth, formatINR, percent, summarize } from '../domain/money';
import { canSubmit, canViewAll } from '../domain/permissions';
import { useInstitute, visibleTo } from '../institute/InstituteState';

export function Dashboard() {
  const { loaded, actor, expenses } = useInstitute();
  const mine = visibleTo(actor, expenses);
  const [month, setMonth] = useState<string | null>(() => currentMonthKey());
  const shown = month ? mine.filter((item) => expenseMonth(item) === month) : mine;
  const summary = summarize(shown);
  const monthSummary = summarize(mine);
  const finance = canViewAll(actor.role);
  const countBase = summary.activeCount;
  const reimbursedShare = percent(summary.reimbursedPaise, summary.spentPaise);
  const period = month ? monthLabel(month) : 'All months';
  return (
    <>
      <Title>Dashboard</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">{finance ? 'Institute' : 'Your expenses'} · {period}</p>
          <h1>{loaded.config.name}</h1>
          <p className="lede">
            {countBase === 0
              ? 'Percentages appear once there is an expense that was not rejected.'
              : `${summary.reimbursedCount} of ${countBase} active expenses are marked reimbursed (${summary.reimbursedCountPercent}%). ${reimbursedShare ?? 0}% of the submitted amount has been recorded as paid.`}
          </p>
        </div>
        {canSubmit(actor.role, true) ? <Link className="btn" to={`/i/${loaded.folderId}/expenses/new`}>Add expense</Link> : null}
      </div>
      <div className="cards">
        <article className="stat"><span>Expenses</span><b>{summary.submittedCount}</b><em>{summary.rejectedCount} rejected, kept out of the totals below</em></article>
        <article className="stat"><span>Amount submitted</span><b>{formatINR(summary.spentPaise)}</b><em>Excludes rejected expenses</em></article>
        <article className="stat"><span>Awaiting review</span><b>{formatINR(summary.pendingReviewPaise)}</b><em>{summary.pendingReviewCount} expenses</em></article>
        <article className="stat"><span>Under review</span><b>{formatINR(summary.inReviewPaise)}</b><em>{summary.inReviewCount} expenses</em></article>
        <article className="stat"><span>Reimbursed</span><b>{formatINR(summary.reimbursedPaise)}</b><em>{summary.reimbursedCount} expenses · {summary.reimbursedAmountPercent ?? '—'}% of submitted amount</em></article>
        <article className="stat"><span>Outstanding</span><b>{formatINR(summary.outstandingPaise)}</b><em>Submitted minus recorded payments. Partial payments stay outstanding.</em></article>
      </div>
      <div className="grid-2">
        <StatusDonut summary={summary} />
        <MonthBars summary={monthSummary} selected={month} onSelect={setMonth} />
      </div>
      <div style={{ marginTop: '0.8rem' }}><CategoryBars summary={summary} /></div>
      <div className="split" style={{ marginTop: '1rem' }}>
        <h2>Recent</h2>
        <Link to={`/i/${loaded.folderId}/expenses`}>View all</Link>
      </div>
      {shown.length === 0 ? <Empty title={month ? `No expenses in ${period}` : 'No expenses yet'}>{month ? 'Choose another month, or show all months.' : 'Submit a bill when you have spent money for the institute.'}</Empty> : (
        <ExpenseRows instituteId={loaded.folderId} items={shown.slice(0, 6)} />
      )}
    </>
  );
}
