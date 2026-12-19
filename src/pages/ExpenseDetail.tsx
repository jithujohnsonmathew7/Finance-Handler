import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Banner, Field, Loader, Modal, StatusBadge, Title, errorText } from '../components/ui';
import { isPartial } from '../components/ExpenseRows';
import { formatBytes, formatDate, formatDateTime, todayISO } from '../domain/format';
import { formatINR, parseRupeesToPaise } from '../domain/money';
import { canEditExpense, canViewExpense } from '../domain/permissions';
import { PAYMENT_METHODS, type PaymentMethod } from '../domain/types';
import type { LoadedExpense } from '../data/repository';
import { actionsFor, visibleMessages } from '../domain/workflow';
import { useInstitute } from '../institute/InstituteState';
import { prepareAttachment, type PreparedFile } from '../lib/compress';

type Dialog = 'reject' | 'info' | 'reply' | 'note' | 'pay' | null;

function billFileName(name: string, expenseNumber: string, mimeType: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || expenseNumber;
  if (mimeType === 'application/pdf' && !cleaned.toLowerCase().endsWith('.pdf')) return `${cleaned}.pdf`;
  return cleaned;
}

export function ExpenseDetail() {
  const { expenseId = '' } = useParams();
  const navigate = useNavigate();
  const { loaded, actor, repository, refreshExpenses, flash } = useInstitute();
  const [record, setRecord] = useState<LoadedExpense | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState('');
  const [replyFile, setReplyFile] = useState<PreparedFile | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [reference, setReference] = useState('');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    let cancelled = false;
    repository.getExpense(expenseId).then((loadedExpense) => {
      if (!cancelled) setRecord(loadedExpense);
    }).catch((caught) => {
      if (!cancelled) setError(errorText(caught));
    });
    return () => {
      cancelled = true;
    };
  }, [expenseId, repository]);

  useEffect(() => {
    if (!record) return undefined;
    let url = '';
    let cancelled = false;
    repository.download(record.expense.attachment.driveFileId).then((blob) => {
      if (cancelled) return;
      const type = record.expense.attachment.mimeType || blob.type || 'application/octet-stream';
      url = URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
      setPreview(url);
    }).catch(() => {
      if (!cancelled) setPreview('');
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [record, repository]);

  if (error) return <Banner tone="bad">{error}</Banner>;
  if (!record) return <Loader label="Opening the expense…" />;
  const { expense } = record;
  if (expense.instituteId !== loaded.folderId || !canViewExpense(actor, expense)) {
    return <Banner tone="warn">You can only open expenses you submitted.</Banner>;
  }
  const actions = actionsFor(expense, actor);
  const messages = visibleMessages(expense, actor.role);
  const methodRule = PAYMENT_METHODS.find((item) => item.id === method);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
      const fresh = await repository.getExpense(expenseId);
      setRecord(fresh);
      await refreshExpenses();
      setDialog(null);
      setText('');
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title>{expense.expenseNumber}</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">{expense.expenseNumber}</p>
          <h1>{expense.purpose}</h1>
          <StatusBadge status={expense.status} partial={isPartial({ status: expense.status, amountPaise: expense.amountPaise, reimbursedPaise: expense.reimbursement?.amountPaise ?? 0 })} />
        </div>
        <Link className="btn quiet" to={`/i/${loaded.folderId}/expenses`}>Back</Link>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <div className="grid-2">
        <section className="panel">
          <p className="money" style={{ fontFamily: 'Fraunces, serif', fontSize: '2rem' }}>{formatINR(expense.amountPaise)}</p>
          <p>Bill {expense.billNumber}</p>
          <p>Purchased {formatDate(expense.purchaseDate)}</p>
          <p>Submitted {formatDateTime(expense.submittedAt)} by {expense.submittedBy.name}</p>
          <p className="fine">{expense.submittedBy.email}</p>
          <p>{expense.category || 'No category'}{expense.vendorName ? ` · ${expense.vendorName}` : ''}</p>
          {expense.notes ? <p>{expense.notes}</p> : null}
          {expense.resubmittedFrom ? <p className="fine">Resubmitted from {expense.resubmittedFrom}.</p> : null}
          {expense.review.startedByName ? <p>Review started by {expense.review.startedByName} on {formatDateTime(expense.review.startedAt || '')}.</p> : null}
          {expense.reimbursement ? (
            <div className="note">
              <strong>Payment recorded</strong>
              <p>{formatINR(expense.reimbursement.amountPaise)} on {formatDate(expense.reimbursement.date)} by {PAYMENT_METHODS.find((item) => item.id === expense.reimbursement?.method)?.label}.</p>
              {expense.reimbursement.transactionReference ? <p>Reference {expense.reimbursement.transactionReference}</p> : null}
              {expense.reimbursement.remarks ? <p>{expense.reimbursement.remarks}</p> : null}
              <p className="fine">Recorded by {expense.reimbursement.byName} on {formatDateTime(expense.reimbursement.recordedAt)}. This does not mean the app sent the money.</p>
              {expense.reimbursement.amountPaise < expense.amountPaise ? <p>Outstanding on this bill: {formatINR(expense.amountPaise - expense.reimbursement.amountPaise)}. A second payment cannot be added to the same expense.</p> : null}
            </div>
          ) : null}
          <div className="btn-row">
            {actions.includes('start_review') ? <button className="btn" type="button" disabled={busy} onClick={() => void run(() => repository.act(loaded, expenseId, { type: 'start_review' }, actor).then((saved) => { flash(saved.warning || 'Review started.'); }))}>Start review</button> : null}
            {actions.includes('take_over') ? <button className="btn" type="button" disabled={busy} onClick={() => void run(() => repository.act(loaded, expenseId, { type: 'take_over' }, actor).then((saved) => { flash(saved.warning || 'You took over the review.'); }))}>Take over review</button> : null}
            {actions.includes('reimburse') ? <button className="btn" type="button" onClick={() => { setPayAmount(((expense.amountPaise - (expense.reimbursement?.amountPaise ?? 0)) / 100).toFixed(2)); setDialog('pay'); }}>Mark reimbursed</button> : null}
            {actions.includes('request_info') ? <button className="btn quiet" type="button" onClick={() => setDialog('info')}>Request information</button> : null}
            {actions.includes('reject') ? <button className="btn danger" type="button" onClick={() => setDialog('reject')}>Reject</button> : null}
            {actions.includes('release_review') ? <button className="btn quiet" type="button" disabled={busy} onClick={() => void run(() => repository.act(loaded, expenseId, { type: 'release_review' }, actor).then((saved) => { flash(saved.warning || 'Returned to the pending queue.'); }))}>Return to pending</button> : null}
            {canEditExpense(actor, expense, loaded.config.status === 'active') ? (
              <Link className="btn quiet" to={`/i/${loaded.folderId}/expenses/${expenseId}/edit`}>Edit expense</Link>
            ) : null}
            {actions.includes('provide_info') ? <button className="btn" type="button" onClick={() => setDialog('reply')}>Send information</button> : null}
            {actions.includes('add_internal_note') ? <button className="btn quiet" type="button" onClick={() => setDialog('note')}>Internal note</button> : null}
            {expense.status === 'REJECTED' && actor.email.toLowerCase() === expense.submittedBy.email.toLowerCase() ? (
              <button
                className="btn"
                type="button"
                onClick={() => navigate(`/i/${loaded.folderId}/expenses/new`, {
                  state: {
                    prefill: {
                      purpose: expense.purpose,
                      amount: (expense.amountPaise / 100).toFixed(2),
                      billNumber: expense.billNumber,
                      purchaseDate: expense.purchaseDate,
                      vendorName: expense.vendorName,
                      category: expense.category,
                      notes: expense.notes,
                      from: expense.expenseNumber,
                    },
                  },
                })}
              >
                Submit again
              </button>
            ) : null}
          </div>
          {expense.status === 'IN_REVIEW' && expense.review.startedByEmail && expense.review.startedByEmail.toLowerCase() !== actor.email.toLowerCase() && !actions.includes('reimburse') ? (
            <p className="fine">This is being reviewed by {expense.review.startedByName}. Take over the review before recording a payment, so two people do not pay it at once.</p>
          ) : null}
          {actor.role === 'ACCOUNTS' && expense.status === 'PENDING_REVIEW' ? (
            <p className="fine">A finance head has to start the review before this can be marked reimbursed.</p>
          ) : null}
        </section>
        <section className="panel">
          <h3>Bill</h3>
          {preview ? (
            expense.attachment.mimeType === 'application/pdf'
              ? <iframe className="preview" title="Uploaded bill" src={preview} />
              : <img className="preview" alt="Uploaded bill" src={preview} />
          ) : <p className="fine">The preview could not be loaded. You can still open the file in Drive if this account has access.</p>}
          <p className="fine">{expense.attachment.compressionNote}</p>
          <p className="fine">Stored file {formatBytes(expense.attachment.storedBytes)} · original {formatBytes(expense.attachment.originalBytes)}.{expense.attachment.originalDriveFileId ? ' The original file is also in Drive.' : ''}</p>
          <div className="btn-row">
            {preview ? <a className="btn quiet small" href={preview} download={billFileName(expense.attachment.storedFileName || expense.attachment.originalFileName, expense.expenseNumber, expense.attachment.mimeType)}>Download</a> : null}
            <a className="btn quiet small" href={`https://drive.google.com/file/d/${expense.attachment.driveFileId}/view`} target="_blank" rel="noreferrer">Open in Drive</a>
          </div>
        </section>
      </div>
      <div className="grid-2" style={{ marginTop: '0.8rem' }}>
        <section className="panel">
          <h3>Messages</h3>
          {messages.length === 0 ? <p className="fine">No messages yet.</p> : messages.map((message) => (
            <article key={message.id} className="note">
              <strong>{message.byName}</strong>
              <span className="badge neutral">{message.visibility === 'internal' ? 'Internal' : 'Shared with member'}</span>
              <p>{message.text}</p>
              <p className="fine">{formatDateTime(message.at)}</p>
            </article>
          ))}
        </section>
        <section className="panel">
          <h3>History</h3>
          <ol className="history">
            {expense.history.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <strong>{entry.action}</strong>
                <div className="fine">{entry.byName} · {formatDateTime(entry.at)}</div>
                {entry.remarks ? <div>{entry.remarks}</div> : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
      {dialog === 'reject' || dialog === 'info' || dialog === 'note' || dialog === 'reply' ? (
        <Modal title={dialog === 'reject' ? 'Reject expense' : dialog === 'info' ? 'Request information' : dialog === 'note' ? 'Internal note' : 'Send information'} onClose={() => setDialog(null)}>
          {error ? <p className="error">{error}</p> : null}
          <Field label={dialog === 'reject' ? 'Reason, shown to the member' : dialog === 'note' ? 'Note, hidden from the member' : 'Message'}>
            <textarea value={text} onChange={(event) => setText(event.target.value)} />
          </Field>
          {dialog === 'reply' ? (
            <Field label="Replace the bill (optional)">
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                prepareAttachment(file).then(setReplyFile).catch((caught) => setError(errorText(caught)));
              }} />
            </Field>
          ) : null}
          <button
            className={dialog === 'reject' ? 'btn danger' : 'btn'}
            type="button"
            disabled={busy}
            onClick={() => void run(async () => {
              if (dialog === 'reject') await repository.act(loaded, expenseId, { type: 'reject', reason: text }, actor);
              if (dialog === 'info') await repository.act(loaded, expenseId, { type: 'request_info', message: text }, actor);
              if (dialog === 'note') await repository.act(loaded, expenseId, { type: 'add_internal_note', message: text }, actor);
              if (dialog === 'reply') {
                const saved = await repository.act(loaded, expenseId, { type: 'provide_info', message: text }, actor);
                if (replyFile) await repository.replaceReceipt(loaded, saved.value, replyFile);
                if (saved.warning) flash(saved.warning);
              }
              flash(dialog === 'reject' ? 'Expense rejected.' : 'Saved.');
            })}
          >
            {busy ? 'Saving…' : 'Confirm'}
          </button>
        </Modal>
      ) : null}
      {dialog === 'pay' ? (
        <Modal title="Record the reimbursement" onClose={() => setDialog(null)}>
          <p>Enter the payment you have already made. This does not transfer money.</p>
          {error ? <p className="error">{error}</p> : null}
          <Field label="Amount paid (INR)">
            <input value={payAmount} onChange={(event) => setPayAmount(event.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Payment date">
            <input type="date" value={payDate} max={todayISO()} onChange={(event) => setPayDate(event.target.value)} />
          </Field>
          <Field label="Payment method">
            <select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </Field>
          <Field label={methodRule?.reference === 'required' ? 'Transaction reference' : 'Transaction reference (optional)'}>
            <input value={reference} onChange={(event) => setReference(event.target.value)} />
          </Field>
          <Field label="Remarks (optional)">
            <textarea value={remarks} onChange={(event) => setRemarks(event.target.value)} />
          </Field>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => {
              const parsed = parseRupeesToPaise(payAmount);
              if ('error' in parsed) {
                setError(parsed.error);
                return;
              }
              void run(async () => {
                const saved = await repository.act(loaded, expenseId, {
                  type: 'reimburse',
                  amountPaise: parsed.paise,
                  date: payDate,
                  method,
                  transactionReference: reference,
                  remarks,
                }, actor);
                flash(saved.warning || `Recorded ${formatINR(parsed.paise)} as paid.`);
              });
            }}
          >
            {busy ? 'Saving…' : 'Confirm payment was made'}
          </button>
        </Modal>
      ) : null}
    </>
  );
}
