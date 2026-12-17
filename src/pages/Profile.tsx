import { Link } from 'react-router-dom';
import { signOut, useAuth } from '../auth/AuthContext';
import { Title } from '../components/ui';
import { roleLabel } from '../domain/format';
import { useInstitute } from '../institute/InstituteState';

export function Profile() {
  const { user } = useAuth();
  const { loaded, role } = useInstitute();
  return (
    <>
      <Title>Profile</Title>
      <div className="panel">
        {user?.picture ? <img className="avatar-lg" src={user.picture} alt="" /> : <div className="avatar-lg">{user?.name.slice(0, 1)}</div>}
        <h1>{user?.name}</h1>
        <p>{user?.email}</p>
        <p><span className="badge neutral">{roleLabel(role)}</span> at {loaded.config.name}</p>
        <p className="fine">Sign-in is handled by Google. This app does not store a password.</p>
        <div className="btn-row">
          <Link className="btn quiet" to="/institutes">Switch institute</Link>
          <button className="btn" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    </>
  );
}
