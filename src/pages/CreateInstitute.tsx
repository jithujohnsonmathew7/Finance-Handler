import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { createRepository } from '../data/repository';
import { isEmail } from '../domain/permissions';
import { Banner, Field, Title, errorText } from '../components/ui';

export function CreateInstitute() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const repository = useMemo(() => createRepository(), []);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return <Navigate to="/sign-in" replace />;

  return (
    <div className="auth">
      <Title>Create institute</Title>
      <form
        className="auth-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length < 2) {
            setError('Enter the institute name.');
            return;
          }
          if (contactEmail && !isEmail(contactEmail)) {
            setError('Enter a valid contact email, or leave it blank.');
            return;
          }
          setBusy(true);
          setError('');
          repository.createInstitute({
            name,
            address,
            contactEmail,
            actor: { email: user.email, name: user.name, role: 'ADMIN' },
          }).then((created) => {
            navigate(`/i/${created.folderId}`);
          }).catch((caught) => {
            setError(errorText(caught));
            setBusy(false);
          });
        }}
      >
        <p className="eyebrow">New institute</p>
        <h1>Create a Drive workspace</h1>
        <p className="lede">This creates a folder in your Google Drive. You become the institute admin. Share it later with members and finance heads. Their bills will go into this Drive, not into anyone else’s.</p>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        <Field label="Institute name">
          <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} />
        </Field>
        <Field label="Address (optional)">
          <input value={address} onChange={(event) => setAddress(event.target.value)} />
        </Field>
        <Field label="Contact email (optional)">
          <input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} type="email" />
        </Field>
        <div className="btn-row">
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Creating the folder…' : 'Create in my Drive'}</button>
          <Link className="btn quiet" to="/institutes">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
