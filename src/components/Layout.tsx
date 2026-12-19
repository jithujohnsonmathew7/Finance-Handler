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
          {logoUrl ? <img className="avatar" src={logoUrl} alt="" /> : <span className="mark">₹</span>}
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
            <Link className="btn quiet small" to={`${root}/notifications`}>{unread ? `${unread} new` : 'Alerts'}</Link>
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
