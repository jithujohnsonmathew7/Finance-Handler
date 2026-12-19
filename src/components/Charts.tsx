import { formatINR, formatINRCompact, type MoneySummary } from '../domain/money';
import { monthLabel } from '../domain/format';
import { STATUS_LABEL, type ExpenseStatus } from '../domain/types';

const TONE: Record<string, string> = {
  PENDING_REVIEW: '#c4841d',
  IN_REVIEW: '#1e4f7a',
  NEEDS_INFORMATION: '#6d3f78',
  REIMBURSED: '#0f5c4c',
  REJECTED: '#9d3a32',
};

export function StatusDonut({ summary }: { summary: MoneySummary }) {
  const slices = summary.byStatus.filter((slice) => slice.count > 0);
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="panel">
      <h3>By status</h3>
      <p className="fine">Counts include rejected expenses. Amount percentages on the cards do not.</p>
      {total === 0 ? <p className="empty">No expenses yet.</p> : (
        <div className="donut-wrap">
          <svg viewBox="0 0 120 120" width="140" height="140" role="img" aria-label="Expenses by status">
            <circle cx="60" cy="60" r={radius} fill="none" stroke="#f3ecdf" strokeWidth="14" />
            {slices.map((slice) => {
              const length = (slice.count / total) * circumference;
              const dash = `${length} ${circumference - length}`;
              const circle = (
                <circle
                  key={slice.status}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={TONE[slice.status] || '#0f5c4c'}
                  strokeWidth="14"
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                />
              );
              offset += length;
              return circle;
            })}
            <text x="60" y="64" textAnchor="middle" fontSize="18" fontFamily="Fraunces, serif" fill="#1c1916">{total}</text>
          </svg>
          <div className="legend">
            {slices.map((slice) => (
              <span key={slice.status}>
                <i className="swatch" style={{ background: TONE[slice.status] }} />
                {STATUS_LABEL[slice.status as ExpenseStatus]} · {slice.count}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function MonthBars({
  summary,
  selected,
  onSelect,
}: {
  summary: MoneySummary;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const items = summary.byMonth.slice(-6);
  const max = Math.max(1, ...items.map((item) => item.paise));
  return (
    <div className="panel">
      <div className="split">
        <h3>By month</h3>
        {selected ? <button className="btn quiet small" type="button" onClick={() => onSelect(null)}>All months</button> : null}
      </div>
      <p className="fine">Submitted amount by purchase month, excluding rejected expenses. Choose a month to update the charts.</p>
      <div className="bars">
        {items.map((item) => (
          <button
            className={`bar-row${selected === item.key ? ' on' : ''}`}
            key={item.key}
            type="button"
            aria-pressed={selected === item.key}
            onClick={() => onSelect(item.key)}
          >
            <span>{monthLabel(item.key)}</span>
            <div className="bar-track" aria-hidden="true"><i style={{ width: `${(item.paise / max) * 100}%` }} /></div>
            <b title={formatINR(item.paise)}>{item.paise ? formatINRCompact(item.paise) : '—'}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CategoryBars({ summary }: { summary: MoneySummary }) {
  const items = summary.byCategory.slice(0, 6);
  const max = Math.max(1, ...items.map((item) => item.paise));
  return (
    <div className="panel">
      <h3>By category</h3>
      <p className="fine">Active expenses only. Rejected bills are left out.</p>
      {items.length === 0 ? <p className="empty">No categorised expenses yet.</p> : (
        <div className="bars">
          {items.map((item) => (
            <div className="bar-row" key={item.category}>
              <span>{item.category}</span>
              <div className="bar-track" aria-hidden="true"><i style={{ width: `${(item.paise / max) * 100}%` }} /></div>
              <b title={formatINR(item.paise)}>{formatINRCompact(item.paise)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
