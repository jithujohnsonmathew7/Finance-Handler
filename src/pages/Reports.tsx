import { useMemo, useState } from 'react';
import { Banner, Field, Title, errorText } from '../components/ui';
import { formatINR } from '../domain/money';
import { canExport, canSaveReports } from '../domain/permissions';
import { expenseOutstanding, matchesReport, periodLabel, reportSheets, type ReportBasis, type ReportScope } from '../domain/reports';
import { useInstitute, visibleTo } from '../institute/InstituteState';
import { toCsv } from '../lib/csv';
import { workbookBlob } from '../lib/xlsx';

export function Reports() {
  const { loaded, actor, expenses, repository, flash } = useInstitute();
  const yearNow = new Date().getFullYear();
  const [year, setYear] = useState(yearNow);
  const [month, setMonth] = useState<number | null>(new Date().getMonth() + 1);
  const [scope, setScope] = useState<ReportScope>('all');
  const [basis, setBasis] = useState<ReportBasis>('purchase');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const rows = visibleTo(actor, expenses).filter((item) => matchesReport(item, { year, month, scope, basis }));
  const outstanding = rows.reduce((sum, item) => sum + expenseOutstanding(item), 0);
  const submitted = rows.filter((item) => item.status !== 'REJECTED').reduce((sum, item) => sum + item.amountPaise, 0);
  const years = useMemo(() => Array.from({ length: 6 }, (_, index) => yearNow - index), [yearNow]);
  if (!canExport(actor.role)) return <Banner tone="warn">Reports are available to finance heads, accounts, and institute admins.</Banner>;

  async function build(full: boolean) {
    const source = full
      ? await repository.loadExpenses(rows.map((item) => item.fileId), (done, total) => setBusy(`Reading ${done} of ${total}`))
      : rows;
    return reportSheets({
      instituteName: loaded.config.name,
      periodLabel: periodLabel(year, month),
      query: { year, month, scope, basis },
      generatedAt: new Date().toISOString(),
      generatedBy: actor.email,
      expenses: source,
    });
  }

  function stamp() {
    return new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
  }

  return (
    <>
      <Title>Reports</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">Exports</p>
          <h1>Monthly and yearly reports</h1>
          <p className="lede">The preview uses the expense list. The file saved to Drive reads each expense again so the purpose and payment details are complete. Rejected expenses are identified and left out of outstanding.</p>
        </div>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy ? <Banner>{busy}</Banner> : null}
      <div className="filters">
        <Field label="Year">
          <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {years.map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Month">
          <select value={month ?? ''} onChange={(event) => setMonth(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Whole year</option>
            {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{periodLabel(year, index + 1)}</option>)}
          </select>
        </Field>
        <Field label="Include">
          <select value={scope} onChange={(event) => setScope(event.target.value as ReportScope)}>
            <option value="all">All expenses</option>
            <option value="outstanding">Outstanding only</option>
            <option value="reimbursed">Reimbursed only</option>
            <option value="rejected">Rejected only</option>
          </select>
        </Field>
        <Field label="Date basis">
          <select value={basis} onChange={(event) => setBasis(event.target.value as ReportBasis)}>
            <option value="purchase">Purchase date</option>
            <option value="submission">Submission date</option>
          </select>
        </Field>
      </div>
      <div className="cards">
        <article className="stat"><span>In this report</span><b>{rows.length}</b></article>
        <article className="stat"><span>Submitted, excluding rejected</span><b>{formatINR(submitted)}</b></article>
        <article className="stat"><span>Outstanding</span><b>{formatINR(outstanding)}</b></article>
      </div>
      <div className="btn-row" style={{ marginTop: '1rem' }}>
        <button
          className="btn quiet"
          type="button"
          disabled={busy !== ''}
          onClick={() => {
            setError('');
            setBusy('Preparing the spreadsheet…');
            build(true).then((sheets) => {
              const blob = workbookBlob(sheets);
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = `expenses-${year}${month ? `-${String(month).padStart(2, '0')}` : ''}.xlsx`;
              anchor.click();
              URL.revokeObjectURL(url);
              setBusy('');
            }).catch((caught) => {
              setBusy('');
              setError(errorText(caught));
            });
          }}
        >
          Download Excel
        </button>
        {canSaveReports(actor.role) ? <button
          className="btn"
          type="button"
          disabled={busy !== ''}
          onClick={() => {
            setError('');
            setBusy('Preparing files…');
            build(true).then(async (sheets) => {
              const base = `expenses-${year}${month ? `-${String(month).padStart(2, '0')}` : ''}-${stamp()}`;
              const excel = workbookBlob(sheets);
              const csv = new Blob([toCsv(sheets[1]?.rows || [])], { type: 'text/csv;charset=utf-8' });
              setBusy('Saving to Google Drive…');
              const folderId = await repository.saveReport(loaded.config, String(year), `${base}.xlsx`, excel, excel.type, actor);
              await repository.saveReport(loaded.config, String(year), `${base}.csv`, csv, 'text/csv', actor);
              flash(`Saved ${base}.xlsx and ${base}.csv in the institute’s Reports folder.`);
              window.open(`https://drive.google.com/drive/folders/${folderId}`, '_blank', 'noopener');
              setBusy('');
            }).catch((caught) => {
              setBusy('');
              setError(errorText(caught));
            });
          }}
        >
          Save Excel and CSV to Drive
        </button> : null}
      </div>
    </>
  );
}
