import { useState, type ReactNode } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { roleLabel } from '../domain/format';
import type { AppRole } from '../domain/types';
import { signOut, useAuth } from '../auth/AuthContext';
import { Modal } from './ui';

export function Layout({
  instituteId,
  name,
  logoUrl,
  role,
  unread,
  showReports,
  showAdmin,
  showAdd,
  children,
}: {
  instituteId: string;
  name: string;
  logoUrl: string;
  role: AppRole;
  unread: number;
  showReports: boolean;
  showAdmin: boolean;
  showAdd: boolean;
  children: ReactNode;
}) {
  const { user } = useAuth();
  const [more, setMore] = useState(false);
  const root = `/i/${instituteId}`;
  const links = [
    { to: root, label: 'Dashboard', end: true },
    { to: `${root}/expenses`, label: 'Expenses', end: false },
    ...(showAdd ? [{ to: `${root}/expenses/new`, label: 'Add expense', end: true }] : []),
    ...(showReports ? [{ to: `${root}/reports`, label: 'Reports', end: true }] : []),
    { to: `${root}/notifications`, label: unread ? `Notifications (${unread})` : 'Notifications', end: true },
    ...(showAdmin ? [
      { to: `${root}/people`, label: 'People', end: true },
      { to: `${root}/audit`, label: 'Audit log', end: true },
      { to: `${root}/settings`, label: 'Settings', end: true },
    ] : []),
  ];
  return (
    <div className="shell">
      <a className="skip" href="#content">Skip to content</a>
      <aside className="side">
        <Link className="brand" to="/institutes">
          {logoUrl ? <img className="avatar" src={logoUrl} alt="" /> : <img className="brand-mark" src="./logo-mark.png" alt="" />}
          <span><strong>{name}</strong><span>{roleLabel(role)}</span></span>
        </Link>
        {links.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            {link.label}
          </NavLink>
        ))}
        <div className="spacer" />
        <p className="fine">Bills stay in this institute’s Google Drive.</p>
        <p className="fine"><a href="./privacy.html">Privacy policy</a></p>
      </aside>
      <div className="main">
        <header className="top">
          <div>
            <strong>{name}</strong>
            <div className="fine">{roleLabel(role)}</div>
          </div>
          <div className="who">
            <Link
              className="alert-link"
              to={`${root}/notifications`}
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M12 22a2.4 2.4 0 0 0 2.4-2.4h-4.8A2.4 2.4 0 0 0 12 22Zm7.2-6.1V11a7.2 7.2 0 0 0-5.5-7V3.2a1.7 1.7 0 1 0-3.4 0V4A7.2 7.2 0 0 0 4.8 11v4.9L3 17.7V19h18v-1.3l-1.8-1.8Z"
                />
              </svg>
              {unread > 0 ? <span className="alert-count">{unread > 99 ? '99+' : unread}</span> : null}
            </Link>
            <Link className="avatar-link" to={`${root}/profile`} aria-label="Open profile">
              {user?.picture ? <img className="avatar" src={user.picture} alt="" /> : <span className="avatar">{user?.name.slice(0, 1) || '?'}</span>}
            </Link>
          </div>
        </header>
        <main id="content" className="content">{children}</main>
      </div>
      <nav className="tabbar" aria-label="Primary">
        <NavLink to={root} end className={({ isActive }) => (isActive ? 'active' : '')}>Home</NavLink>
        <NavLink to={`${root}/expenses`} className={({ isActive }) => (isActive ? 'active' : '')}>Bills</NavLink>
        {showAdd ? <NavLink to={`${root}/expenses/new`} className={({ isActive }) => (isActive ? 'active' : '')}>Add</NavLink> : null}
        {!showAdd && showReports ? <NavLink to={`${root}/reports`} className={({ isActive }) => (isActive ? 'active' : '')}>Reports</NavLink> : null}
        <NavLink to={`${root}/notifications`} className={({ isActive }) => (isActive ? 'active' : '')}>Alerts</NavLink>
        <button type="button" onClick={() => setMore(true)}>More</button>
      </nav>
      {more ? (
        <Modal title="More" onClose={() => setMore(false)}>
          <div className="stack">
            {links.map((link) => (
              <Link className="menu-link" key={link.to} to={link.to} onClick={() => setMore(false)}>{link.label}</Link>
            ))}
            <Link className="menu-link" to="/institutes" onClick={() => setMore(false)}>Switch institute</Link>
            <button className="btn quiet" type="button" onClick={() => void signOut()}>Sign out</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
