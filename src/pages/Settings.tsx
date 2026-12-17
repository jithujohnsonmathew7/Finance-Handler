import { useState } from 'react';
import { Banner, Field, Title, errorText } from '../components/ui';
import { isEmail, canManageInstitute } from '../domain/permissions';
import { useInstitute } from '../institute/InstituteState';
import { prepareAttachment } from '../lib/compress';

export function Settings() {
  const { loaded, actor, repository, setLoaded, flash } = useInstitute();
  const [name, setName] = useState(loaded.config.name);
  const [address, setAddress] = useState(loaded.config.address);
  const [contactEmail, setContactEmail] = useState(loaded.config.contactEmail);
  const [categories, setCategories] = useState(loaded.config.categories.join('\n'));
  const [retainOriginals, setRetainOriginals] = useState(loaded.config.retainOriginals);
  const [active, setActive] = useState(loaded.config.status === 'active');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!canManageInstitute(actor.role)) return <Banner tone="warn">Only an institute admin can change these settings.</Banner>;

  return (
    <>
      <Title>Settings</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">Institute</p>
          <h1>Settings</h1>
          <p className="lede">Drive is connected for this folder. Expense files are kept in the institute’s Google Drive. Turning the institute inactive pauses new submissions and does not delete records.</p>
        </div>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          const nextCategories = categories.split('\n').map((item) => item.trim()).filter(Boolean);
          if (name.trim().length < 2) {
            setError('Enter the institute name.');
            return;
          }
          if (contactEmail && !isEmail(contactEmail)) {
            setError('Enter a valid contact email or leave it blank.');
            return;
          }
          if (nextCategories.length === 0) {
            setError('Keep at least one category.');
            return;
          }
          setBusy(true);
          setError('');
          repository.updateInstitute(loaded, (config) => ({
            ...config,
            name: name.trim(),
            address: address.trim(),
            contactEmail: contactEmail.trim(),
            categories: nextCategories,
            retainOriginals,
            status: active ? 'active' : 'inactive',
          })).then(async (next) => {
            setLoaded(next);
            const warning = await repository.audit(next.config, actor, 'Institute updated', `Updated settings for ${next.config.name}.`, loaded.folderId);
            flash(warning || 'Settings saved.');
          }).catch((caught) => setError(errorText(caught))).finally(() => setBusy(false));
        }}
      >
        <Field label="Name"><input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} /></Field>
        <Field label="Address"><input value={address} onChange={(event) => setAddress(event.target.value)} /></Field>
        <Field label="Contact email"><input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} /></Field>
        <Field label="Categories, one per line"><textarea value={categories} onChange={(event) => setCategories(event.target.value)} /></Field>
        <div className="checks">
          <label><input type="checkbox" checked={retainOriginals} onChange={(event) => setRetainOriginals(event.target.checked)} /> Keep original images beside the compressed copy</label>
          <label><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Institute is active</label>
        </div>
        <p className="fine">JPEG and PNG receipts may be recompressed at quality 91. That is lossy. PDFs are stored unchanged. Originals are kept when this box is on and the image was actually recompressed.</p>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
      </form>
      <form
        className="panel"
        style={{ marginTop: '0.8rem' }}
        onSubmit={(event) => {
          event.preventDefault();
          const file = (event.currentTarget.elements.namedItem('logo') as HTMLInputElement).files?.[0];
          if (!file) return;
          if (!file.type.startsWith('image/')) {
            setError('Choose a PNG or JPG logo.');
            return;
          }
          setBusy(true);
          prepareAttachment(file).then((prepared) => repository.uploadLogo(loaded, prepared)).then((next) => {
            setLoaded(next);
            flash('Logo updated.');
          }).catch((caught) => setError(errorText(caught))).finally(() => setBusy(false));
        }}
      >
        <Field label="Logo">
          <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
        </Field>
        <button className="btn quiet" type="submit" disabled={busy}>Upload logo</button>
      </form>
      <p className="fine">Folder ID: {loaded.folderId}</p>
      <p><a href={`https://drive.google.com/drive/folders/${loaded.folderId}`} target="_blank" rel="noreferrer">Open the institute folder in Drive</a></p>
    </>
  );
}
