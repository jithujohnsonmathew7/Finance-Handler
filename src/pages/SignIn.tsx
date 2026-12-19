import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { clientId, signIn } from '../auth/googleAuth';
import { useAuth } from '../auth/AuthContext';
import { Banner, Title, errorText } from '../components/ui';

export function SignIn() {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const configured = Boolean(clientId());
  if (user) return <Navigate to="/" replace />;

  return (
    <div className="auth">
      <Title>Sign in</Title>
      <section className="auth-card">
        <div className="mark" aria-hidden="true">₹</div>
        <p className="eyebrow">Finance Handler</p>
        <h1>Bills in. Reimbursements recorded.</h1>
        <p className="lede">
          A member submits a receipt. A finance head reviews it. When the money has actually been paid, the finance head records that payment. Nothing here sends money.
        </p>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        {configured ? (
          <>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setError('');
                signIn().catch((caught) => setError(errorText(caught))).finally(() => setBusy(false));
              }}
            >
              {busy ? 'Waiting for Google…' : 'Continue with Google'}
            </button>
            <p className="fine">
              Receipts are uploaded to the institute’s own Google Drive. They are not stored on this website. Allow the sign-in pop-up. If Google says the app is unverified, click Advanced, then continue. On the Drive screen, tick the Drive checkbox if one is shown, then click Continue.
              {' '}<a href="./privacy.html">Privacy policy</a>
              {' · '}<a href="./terms.html">Terms of service</a>
            </p>
          </>
        ) : (
          <>
            <Banner tone="warn">This copy of the app does not have a Google sign-in client yet.</Banner>
            <ol className="steps">
              <li>In Google Cloud, create a Web OAuth client and enable the Google Drive API.</li>
              <li>Add this site’s origin, for example <code>http://localhost:5173</code> or <code>https://your-name.github.io</code>.</li>
              <li>Put the client ID in <code>.env</code> as <code>VITE_GOOGLE_CLIENT_ID</code> and rebuild.</li>
              <li>While the consent screen is in testing, add every member as a test user.</li>
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
