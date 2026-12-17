import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { signOut, useAuth } from '../auth/AuthContext';
import { createRepository, type LoadedInstitute } from '../data/repository';
import { formatINR, summarize } from '../domain/money';
import { roleLabel } from '../domain/format';
import { parseDriveFolderId } from '../domain/ids';
import { platformAdmins } from '../auth/googleAuth';
import { resolveRole } from '../domain/permissions';
import { Banner, Field, Title, errorText } from '../components/ui';

export function Institutes() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const repository = useMemo(() => createRepository(), []);
  const [institutes, setInstitutes] = useState<LoadedInstitute[]>([]);
  const [totals, setTotals] = useState<Record<string, { count: number; outstanding: number; reimbursed: number; pending: number }>>({});
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    repository.listInstitutes().then((list) => {
      if (cancelled) return;
      setInstitutes(list);
      setLoading(false);
      list.forEach(async (institute) => {
        try {
          const expenses = await repository.listExpenses(institute.config);
          if (cancelled) return;
          const summary = summarize(expenses.items);
          setTotals((current) => ({
            ...current,
            [institute.folderId]: {
              count: summary.activeCount,
              outstanding: summary.outstandingPaise,
              reimbursed: summary.reimbursedPaise,
              pending: summary.pendingReviewCount,
            },
          }));
        } catch {
          // The card still opens if a summary cannot be read.
        }
      });
    }).catch((caught) => {
      if (!cancelled) {
        setError(errorText(caught));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [repository, user]);

  if (!user) return <Navigate to="/sign-in" replace />;
  const shown = institutes.filter((institute) => institute.config.name.toLowerCase().includes(query.trim().toLowerCase()));
  const loadedTotals = Object.values(totals);
  const memberships = institutes.reduce((sum, institute) => sum + institute.config.members.filter((member) => member.status === 'active').length, 0);
  const financeHeads = institutes.reduce((sum, institute) => sum + institute.config.members.filter((member) => member.status === 'active' && member.role === 'FINANCE_HEAD').length, 0);

  return (
    <div className="content" style={{ maxWidth: 980, margin: '0 auto' }}>
      <Title>Institutes</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">Signed in as {user.email}</p>
          <h1>Institutes</h1>
          <p className="lede">You only see folders this Google account can open. One institute cannot read another institute’s Drive.</p>
        </div>
        <div className="btn-row">
          <Link className="btn" to="/institutes/new">Create institute</Link>
          <button className="btn quiet" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <div className="cards">
        <article className="stat"><span>Institutes</span><b>{institutes.length}</b></article>
        <article className="stat"><span>Active memberships</span><b>{memberships}</b><em>People can appear in more than one shared folder.</em></article>
        <article className="stat"><span>Finance heads</span><b>{financeHeads}</b><em>Admins can also review.</em></article>
        <article className="stat"><span>Outstanding</span><b>{loadedTotals.length ? formatINR(loadedTotals.reduce((sum, item) => sum + item.outstanding, 0)) : '…'}</b><em>Rejected expenses are excluded.</em></article>
        <article className="stat"><span>Reimbursed</span><b>{loadedTotals.length ? formatINR(loadedTotals.reduce((sum, item) => sum + item.reimbursed, 0)) : '…'}</b></article>
        <article className="stat"><span>Awaiting review</span><b>{loadedTotals.length ? loadedTotals.reduce((sum, item) => sum + item.pending, 0) : '…'}</b></article>
      </div>
      <div className="filters">
        <input className="grow" placeholder="Search institutes" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search institutes" />
      </div>
      {loading ? <p className="loading">Looking in Google Drive…</p> : null}
      {!loading && shown.length === 0 ? <p className="empty">No institute folder is shared with this account yet. Create one, or paste a folder link from an admin.</p> : null}
      <div className="stack">
        {shown.map((institute) => {
          const role = resolveRole(user.email, institute.config, platformAdmins());
          const total = totals[institute.folderId];
          return (
            <Link key={institute.folderId} className="expense" to={`/i/${institute.folderId}`}>
              <strong>{institute.config.name}</strong>
              <span className="badge neutral">{role === 'BLOCKED' ? 'No access' : roleLabel(role)}</span>
              <div className="meta">
                {institute.config.status === 'inactive' ? 'Inactive · ' : ''}
                {total ? `${total.pending} pending · ${formatINR(total.outstanding)} outstanding` : 'Reading totals…'}
              </div>
            </Link>
          );
        })}
      </div>
      <form
        className="panel"
        style={{ marginTop: '1rem' }}
        onSubmit={(event) => {
          event.preventDefault();
          const id = parseDriveFolderId(folder);
          if (!id) {
            setError('Paste a Google Drive folder link or folder ID.');
            return;
          }
          navigate(`/i/${id}`);
        }}
      >
        <h3>Open a shared folder</h3>
        <Field label="Folder link or ID">
          <input value={folder} onChange={(event) => setFolder(event.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
        </Field>
        <button className="btn" type="submit">Open</button>
      </form>
    </div>
  );
}
