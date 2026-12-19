import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Banner, Field, Loader, Title, errorText } from '../components/ui';
import type { LoadedExpense } from '../data/repository';
import { formatBytes, todayISO } from '../domain/format';
import { canEditExpense, canViewExpense } from '../domain/permissions';
import { validateNewExpense } from '../domain/workflow';
import { useInstitute } from '../institute/InstituteState';
import { prepareAttachment, type PreparedFile } from '../lib/compress';

export function EditExpense() {
  const { expenseId = '' } = useParams();
  const navigate = useNavigate();
  const { loaded, actor, repository, refreshExpenses, flash } = useInstitute();
  const [record, setRecord] = useState<LoadedExpense | null>(null);
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [category, setCategory] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');
  const [prepared, setPrepared] = useState<PreparedFile | null>(null);
  const [original, setOriginal] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previewRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    repository.getExpense(expenseId).then((loadedExpense) => {
      if (cancelled) return;
      const expense = loadedExpense.expense;
      setRecord(loadedExpense);
      setAmount((expense.amountPaise / 100).toFixed(2));
      setPurpose(expense.purpose);
      setBillNumber(expense.billNumber);
      setPurchaseDate(expense.purchaseDate);
      setCategory(expense.category);
      setVendorName(expense.vendorName);
      setNotes(expense.notes);
    }).catch((caught) => {
      if (!cancelled) setError(errorText(caught));
    });
    return () => {
      cancelled = true;
    };
  }, [expenseId, repository]);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  async function onFile(file: File | undefined) {
    if (!file || !record || !canEditExpense(actor, record.expense, loaded.config.status === 'active')) return;
    setError('');
    setBusy(true);
    try {
      const next = await prepareAttachment(file);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = next.previewUrl;
      setPrepared(next);
      setOriginal(file);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  if (error && !record) return <Banner tone="bad">{error}</Banner>;
  if (!record) return <Loader label="Opening the expense…" />;
  const { expense } = record;
  if (expense.instituteId !== loaded.folderId || !canViewExpense(actor, expense)) {
    return <Banner tone="warn">You can only open expenses you submitted.</Banner>;
  }
  const allowed = canEditExpense(actor, expense, loaded.config.status === 'active');

  return (
    <>
      <Title>Edit expense</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">{expense.expenseNumber}</p>
          <h1>Edit expense</h1>
          <p className="lede">You can change this bill while it is pending review or waiting for information. The expense number stays the same.</p>
        </div>
        <Link className="btn quiet" to={`/i/${loaded.folderId}/expenses/${expenseId}`}>Back</Link>
      </div>
      {!allowed ? <Banner tone="warn">This expense can no longer be edited. You can change it only while it is pending review or waiting for information.</Banner> : null}
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          if (!allowed) return;
          const checked = validateNewExpense({
            amountRaw: amount,
            purpose,
            billNumber,
            purchaseDate,
            vendorName,
            category,
            notes,
            categories: loaded.config.categories,
            today: todayISO(),
            hasFile: true,
          });
          if ('errors' in checked) {
            setErrors(checked.errors);
            return;
          }
          setBusy(true);
          setErrors({});
          setError('');
          repository.updateExpense({
            loaded,
            actor,
            fileId: expenseId,
            amountPaise: checked.amountPaise,
            purpose,
            billNumber,
            purchaseDate,
            vendorName,
            category,
            notes,
            prepared,
            originalFile: loaded.config.retainOriginals ? original : null,
          }).then(async (saved) => {
            await refreshExpenses();
            flash(saved.warning || `${saved.value.expense.expenseNumber} was updated.`);
            navigate(`/i/${loaded.folderId}/expenses/${expenseId}`);
          }).catch((caught) => {
            setError(errorText(caught));
            setBusy(false);
          });
        }}
      >
        <Field label="Amount (INR)" error={errors.amount}>
          <div className="amount-field">
            <b>₹</b>
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" required disabled={!allowed} />
          </div>
        </Field>
        <Field label="Purpose" error={errors.purpose}>
          <input value={purpose} onChange={(event) => setPurpose(event.target.value)} required maxLength={500} disabled={!allowed} />
        </Field>
        <Field label="Bill or invoice number" error={errors.billNumber}>
          <input value={billNumber} onChange={(event) => setBillNumber(event.target.value)} required maxLength={80} disabled={!allowed} />
        </Field>
        <Field label="Purchase date" error={errors.purchaseDate}>
          <input type="date" value={purchaseDate} max={todayISO()} onChange={(event) => setPurchaseDate(event.target.value)} required disabled={!allowed} />
        </Field>
        <Field label="Category (optional)" error={errors.category}>
          <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={!allowed}>
            <option value="">None</option>
            {loaded.config.categories.map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Vendor or shop (optional)" error={errors.vendorName}>
          <input value={vendorName} onChange={(event) => setVendorName(event.target.value)} maxLength={120} disabled={!allowed} />
        </Field>
        <Field label="Notes (optional)" error={errors.notes}>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} disabled={!allowed} />
        </Field>
        <Field label="Replace the bill (optional)">
          <p className="fine">Current file: {expense.attachment.originalFileName}</p>
          <div className="btn-row">
            <label className="btn quiet">
              Take photo
              <input hidden type="file" accept="image/*" capture="environment" disabled={!allowed} onChange={(event) => void onFile(event.target.files?.[0])} />
            </label>
            <label className="btn quiet">
              Choose file
              <input hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.pdf" disabled={!allowed} onChange={(event) => void onFile(event.target.files?.[0])} />
            </label>
          </div>
        </Field>
        {prepared ? (
          <div className="note">
            {prepared.mimeType === 'application/pdf' ? (
              <iframe className="preview" title="Bill preview" src={prepared.previewUrl} />
            ) : (
              <img className="preview" alt="Preview of the replacement bill" src={prepared.previewUrl} />
            )}
            <p>{prepared.note}</p>
            <p className="fine">Original {formatBytes(prepared.originalBytes)} · file to store {formatBytes(prepared.storedBytes)}.</p>
            <button className="btn quiet small" type="button" onClick={() => { URL.revokeObjectURL(prepared.previewUrl); previewRef.current = ''; setPrepared(null); setOriginal(null); }}>Keep the current bill</button>
          </div>
        ) : null}
        <div className="btn-row">
          <button className="btn" type="submit" disabled={!allowed || busy}>{busy ? 'Saving…' : 'Save changes'}</button>
          <Link className="btn quiet" to={`/i/${loaded.folderId}/expenses/${expenseId}`}>Cancel</Link>
        </div>
      </form>
    </>
  );
}
