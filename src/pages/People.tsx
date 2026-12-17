import { useState } from 'react';
import { Banner, Field, Title, errorText } from '../components/ui';
import { roleLabel } from '../domain/format';
import { canManageInstitute } from '../domain/permissions';
import type { MemberRole } from '../domain/types';
import { useInstitute } from '../institute/InstituteState';

export function People() {
  const { loaded, actor, repository, setLoaded, flash } = useInstitute();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('USER');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!canManageInstitute(actor.role)) return <Banner tone="warn">Only an institute admin can add people or change roles.</Banner>;

  return (
    <>
      <Title>People</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">Access</p>
          <h1>People</h1>
          <p className="lede">Inviting someone shares the institute folder with their Google account and records their role. Finance heads review expenses. Members only see their own expenses in the app. Anyone with Editor access in Drive can still open the files directly.</p>
        </div>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          repository.invite(loaded, actor, email, role).then((saved) => {
            setLoaded(saved.value);
            setEmail('');
            flash(saved.warning || `Shared the folder with ${email.trim().toLowerCase()}.`);
          }).catch((caught) => setError(errorText(caught))).finally(() => setBusy(false));
        }}
      >
        <div className="filters">
          <Field label="Google account email">
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(event) => setRole(event.target.value as MemberRole)}>
              <option value="USER">Member</option>
              <option value="FINANCE_HEAD">Finance head</option>
              <option value="ADMIN">Institute admin</option>
            </select>
          </Field>
        </div>
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Sharing…' : 'Share folder and add'}</button>
      </form>
      <div className="panel" style={{ marginTop: '0.8rem' }}>
        {loaded.config.members.map((member) => (
          <div className="person" key={member.email}>
            <div>
              <strong>{member.name}</strong>
              <div className="fine">{member.email} · {roleLabel(member.role)} · {member.status}</div>
            </div>
            <div className="btn-row">
              <select
                aria-label={`Role for ${member.email}`}
                value={member.role}
                onChange={(event) => {
                  const next = event.target.value as MemberRole;
                  repository.changeMember(loaded, actor, member.email, { role: next }).then((saved) => {
                    setLoaded(saved.value);
                    flash(saved.warning || 'Role updated.');
                  }).catch((caught) => setError(errorText(caught)));
                }}
              >
                <option value="USER">Member</option>
                <option value="FINANCE_HEAD">Finance head</option>
                <option value="ADMIN">Admin</option>
              </select>
              {member.status === 'active' ? (
                <button className="btn quiet small" type="button" onClick={() => {
                  repository.changeMember(loaded, actor, member.email, { status: 'inactive' }).then((saved) => {
                    setLoaded(saved.value);
                    flash(saved.warning || `${member.email} is inactive.`);
                  }).catch((caught) => setError(errorText(caught)));
                }}>Deactivate</button>
              ) : (
                <button className="btn small" type="button" onClick={() => {
                  repository.changeMember(loaded, actor, member.email, { status: 'active' }).then((saved) => {
                    setLoaded(saved.value);
                    flash(saved.warning || `${member.email} is active again.`);
                  }).catch((caught) => setError(errorText(caught)));
                }}>Activate</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
