import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useParams } from 'react-router-dom';
import { platformAdmins, useAuth } from '../auth/AuthContext';
import { canExport, canManageInstitute, canSubmit, canViewAll } from '../domain/permissions';
import { resolveRole } from '../domain/permissions';
import type { Actor, AppRole, ExpenseListItem } from '../domain/types';
import { createRepository, type LoadedInstitute, type Notice, type Repository } from '../data/repository';
import { Banner, Loader, errorText } from '../components/ui';
import { Layout } from '../components/Layout';

type Controller = {
  loaded: LoadedInstitute;
  role: AppRole;
  actor: Actor;
  expenses: ExpenseListItem[];
  truncated: boolean;
  notices: Notice[];
  repository: Repository;
  message: string;
  flash: (text: string) => void;
  refreshExpenses: () => Promise<void>;
  refreshNotices: () => Promise<void>;
  setLoaded: (loaded: LoadedInstitute) => void;
  logoUrl: string;
};

const Context = createContext<Controller | null>(null);

export function useInstitute(): Controller {
  const value = useContext(Context);
  if (!value) throw new Error('Open an institute first.');
  return value;
}

export function visibleTo(actor: Actor, expenses: ExpenseListItem[]): ExpenseListItem[] {
  if (canViewAll(actor.role)) return expenses;
  const email = actor.email.toLowerCase();
  return expenses.filter((item) => item.submitterEmail.toLowerCase() === email);
}

export function InstituteShell() {
  const { instituteId = '' } = useParams();
  const { user } = useAuth();
  const repository = useMemo(() => createRepository(), []);
  const [loaded, setLoaded] = useState<LoadedInstitute | null>(null);
  const [role, setRole] = useState<AppRole>('USER');
  const [expenses, setExpenses] = useState<ExpenseListItem[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const opened = await repository.openInstitute(instituteId);
        const withMember = await repository.ensureMember(opened, user, platformAdmins());
        const nextRole = resolveRole(user.email, withMember.config, platformAdmins());
        if (cancelled) return;
        setLoaded(withMember);
        setRole(nextRole);
        localStorage.setItem('fh.lastInstitute', instituteId);
        if (nextRole === 'BLOCKED') return;
        const [list, notes] = await Promise.all([
          repository.listExpenses(withMember.config),
          repository.listNotices(withMember.config, user.email),
        ]);
        if (cancelled) return;
        setExpenses(list.items);
        setTruncated(list.truncated);
        setNotices(notes);
      } catch (caught) {
        if (!cancelled) setError(errorText(caught));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [instituteId, repository, user]);

  useEffect(() => {
    if (!loaded?.config.logoFileId) {
      setLogoUrl('');
      return undefined;
    }
    let url = '';
    let cancelled = false;
    repository.download(loaded.config.logoFileId).then((blob) => {
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      setLogoUrl(url);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [loaded?.config.logoFileId, repository]);

  if (!user) return <Navigate to="/sign-in" replace />;
  if (loading) return <Loader label="Opening the institute folder…" />;
  if (error || !loaded) {
    return (
      <div className="auth">
        <div className="auth-card">
          <h1>This institute did not open</h1>
          <Banner tone="bad">{error || 'The folder has no Finance Handler institute file.'}</Banner>
          <p className="lede">Sign in with the Google account that was given access to the institute folder. Finance Handler will not store the bill anywhere else.</p>
          <Link className="btn" to="/institutes">Back to institutes</Link>
        </div>
      </div>
    );
  }

  const actor: Actor = { email: user.email, name: user.name, role };
  const refreshExpenses = async () => {
    const list = await repository.listExpenses(loaded.config);
    setExpenses(list.items);
    setTruncated(list.truncated);
  };
  const refreshNotices = async () => {
    setNotices(await repository.listNotices(loaded.config, user.email));
  };
  const controller: Controller = {
    loaded,
    role,
    actor,
    expenses,
    truncated,
    notices,
    repository,
    message,
    flash: setMessage,
    refreshExpenses,
    refreshNotices,
    setLoaded,
    logoUrl,
  };

  if (role === 'BLOCKED') {
    return (
      <div className="auth">
        <div className="auth-card">
          <h1>{loaded.config.name}</h1>
          <Banner tone="warn">Your access to this institute is inactive. An admin can turn it back on.</Banner>
          <Link className="btn quiet" to="/institutes">Switch institute</Link>
        </div>
      </div>
    );
  }

  return (
    <Context.Provider value={controller}>
      <Layout
        instituteId={instituteId}
        name={loaded.config.name}
        logoUrl={logoUrl}
        role={role}
        unread={notices.filter((notice) => !notice.readAt).length}
        showReports={canExport(role)}
        showAdmin={canManageInstitute(role)}
        showAdd={canSubmit(role, true)}
      >
        {loaded.config.status === 'inactive' ? <Banner tone="warn">This institute is inactive. New expenses are paused. Existing records stay in Google Drive.</Banner> : null}
        {truncated ? <Banner tone="warn">This institute has more expenses than the app loaded in one pass. Reports may be incomplete until the list is smaller.</Banner> : null}
        {message ? <Banner>{message}</Banner> : null}
        <Outlet />
      </Layout>
    </Context.Provider>
  );
}
