import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Banner, Field, Title, errorText } from '../components/ui';
import { formatBytes } from '../domain/format';
import { todayISO } from '../domain/format';
import { canSubmit } from '../domain/permissions';
import { validateNewExpense } from '../domain/workflow';
import { useInstitute } from '../institute/InstituteState';
import { prepareAttachment, type PreparedFile } from '../lib/compress';

type Prefill = {
  purpose?: string;
  amount?: string;
  billNumber?: string;
  purchaseDate?: string;
  vendorName?: string;
  category?: string;
  notes?: string;
  from?: string;
};

export function NewExpense() {
  const { loaded, actor, repository, refreshExpenses, flash } = useInstitute();
  const navigate = useNavigate();
  const location = useLocation();
  const prefill = (location.state as { prefill?: Prefill } | null)?.prefill;
  const [amount, setAmount] = useState(prefill?.amount || '');
  const [purpose, setPurpose] = useState(prefill?.purpose || '');
  const [billNumber, setBillNumber] = useState(prefill?.billNumber || '');
  const [purchaseDate, setPurchaseDate] = useState(prefill?.purchaseDate || todayISO());
  const [category, setCategory] = useState(prefill?.category || '');
  const [vendorName, setVendorName] = useState(prefill?.vendorName || '');
  const [notes, setNotes] = useState(prefill?.notes || '');
  const [prepared, setPrepared] = useState<PreparedFile | null>(null);
  const [original, setOriginal] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previewRef = useRef('');
  const allowed = canSubmit(actor.role, loaded.config.status === 'active');

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const next = await prepareAttachment(file);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = next.previewUrl;
      setPrepared(next);
      setOriginal(file);
      setErrors((current) => ({ ...current, file: '' }));
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title>Add expense</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">New expense</p>
          <h1>Submit a bill</h1>
          <p className="lede">It starts as pending review. A finance head has to record the payment later. Submitting does not reimburse you.</p>
        </div>
      </div>
      {!allowed ? <Banner tone="warn">{actor.role === 'ACCOUNTS' ? 'Accounts / viewer can see expenses and record a payment after review. This role cannot submit a bill.' : 'New expenses are paused while the institute is inactive, or your access is inactive.'}</Banner> : null}
      {prefill?.from ? <Banner>This is a new submission based on {prefill.from}. The rejected expense stays in the record.</Banner> : null}
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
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
            hasFile: Boolean(prepared),
          });
          if ('errors' in checked) {
            setErrors(checked.errors);
            return;
          }
          if (!prepared) return;
          setBusy(true);
          setErrors({});
          repository.createExpense({
            loaded,
            actor,
            amountPaise: checked.amountPaise,
            purpose,
            billNumber,
            purchaseDate,
            vendorName,
            category,
            notes,
            resubmittedFrom: prefill?.from || null,
            prepared,
            originalFile: loaded.config.retainOriginals ? original : null,
          }).then(async (saved) => {
            await refreshExpenses();
            flash(saved.warning || `${saved.value.expense.expenseNumber} was submitted and is pending review.`);
            navigate(`/i/${loaded.folderId}/expenses/${saved.value.fileId}`);
          }).catch((caught) => {
            setError(errorText(caught));
            setBusy(false);
          });
        }}
      >
        <Field label="Amount (INR)" error={errors.amount}>
          <div className="amount-field">
            <b>₹</b>
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0.00" required />
          </div>
        </Field>
        <Field label="Purpose" error={errors.purpose}>
          <input value={purpose} onChange={(event) => setPurpose(event.target.value)} required maxLength={500} />
        </Field>
        <Field label="Bill or invoice number" error={errors.billNumber}>
          <input value={billNumber} onChange={(event) => setBillNumber(event.target.value)} required maxLength={80} />
        </Field>
        <Field label="Purchase date" error={errors.purchaseDate}>
          <input type="date" value={purchaseDate} max={todayISO()} onChange={(event) => setPurchaseDate(event.target.value)} required />
        </Field>
        <Field label="Category (optional)" error={errors.category}>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">None</option>
            {loaded.config.categories.map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
        <Field label="Vendor or shop (optional)" error={errors.vendorName}>
          <input value={vendorName} onChange={(event) => setVendorName(event.target.value)} maxLength={120} />
        </Field>
        <Field label="Notes (optional)" error={errors.notes}>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
        </Field>
        <Field label="Bill, receipt, or invoice" error={errors.file}>
          <div className="btn-row">
            <label className="btn quiet">
              Take photo
              <input hidden type="file" accept="image/*" capture="environment" onChange={(event) => void onFile(event.target.files?.[0])} />
            </label>
            <label className="btn quiet">
              Choose file
              <input hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.pdf" onChange={(event) => void onFile(event.target.files?.[0])} />
            </label>
          </div>
        </Field>
        {prepared ? (
          <div className="note">
            {prepared.mimeType === 'application/pdf' ? (
              <iframe className="preview" title="Bill preview" src={prepared.previewUrl} />
            ) : (
              <img className="preview" alt="Preview of the bill that will be uploaded" src={prepared.previewUrl} />
            )}
            <p>{prepared.note}</p>
            <p className="fine">Original {formatBytes(prepared.originalBytes)} · file to store {formatBytes(prepared.storedBytes)}. {loaded.config.retainOriginals && prepared.compressed ? 'The original file is uploaded as well, for the audit trail.' : 'Only this version is uploaded.'}</p>
            <div className="btn-row">
              <a className="btn quiet small" href={prepared.previewUrl} download={prepared.fileName}>Download</a>
              <button className="btn quiet small" type="button" onClick={() => { URL.revokeObjectURL(prepared.previewUrl); previewRef.current = ''; setPrepared(null); setOriginal(null); }}>Remove file</button>
            </div>
          </div>
        ) : null}
        <div className="btn-row">
          <button className="btn" type="submit" disabled={!allowed || busy}>{busy ? 'Working…' : 'Submit for review'}</button>
          <Link className="btn quiet" to={`/i/${loaded.folderId}/expenses`}>Cancel</Link>
        </div>
      </form>
    </>
  );
}
