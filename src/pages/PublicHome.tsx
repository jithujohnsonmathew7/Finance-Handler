import { useState } from 'react';
import { Link } from 'react-router-dom';
import { clientId, signIn } from '../auth/googleAuth';
import { Banner, Title, errorText } from '../components/ui';

export function PublicHome() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const configured = Boolean(clientId());

  return (
    <div className="auth">
      <Title>Home</Title>
      <section className="auth-card public-home">
        <div className="mark" aria-hidden="true">₹</div>
        <p className="eyebrow">Finance Handler</p>
        <h1>Bills in. Reimbursements recorded.</h1>
        <p className="lede">
          Finance Handler is for institutes, churches, and other organisations. A member submits a bill. A finance head reviews it. When the money has already been paid, the payment is recorded. The app does not send money.
        </p>
        <h2>What the app does</h2>
        <ul className="steps">
          <li>Members submit expenses with a receipt, and can edit a bill while it is still waiting for review.</li>
          <li>Finance heads review, reject, or ask for more information.</li>
          <li>Accounts can view the same expenses, download bills and reports, and record a payment after review has started.</li>
          <li>Admins invite people and choose each person’s role.</li>
        </ul>
        <h2>Why Google sign-in and Drive are requested</h2>
        <p>
          Each institute keeps its own records in that institute’s Google Drive. Sign-in tells the app which Google account is opening the site. Drive access lets the app save receipts, expense records, reports, and invitations in the institute folder. Only a Google account that has been invited, or that created the institute, can open that folder.
        </p>
        <p>
          There is no separate Finance Handler password. People still choose Continue with Google, because that is how the invited Gmail account is recognised.
        </p>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        {configured ? (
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
        ) : (
          <Banner tone="warn">This copy of the app does not have a Google sign-in client yet.</Banner>
        )}
        <p className="fine">
          Receipts stay in the institute’s Google Drive. They are not stored on this website.
          {' '}<a href="./privacy.html">Privacy policy</a>
          {' · '}<a href="./terms.html">Terms of service</a>
          {' · '}<Link to="/sign-in">Sign in</Link>
        </p>
      </section>
    </div>
  );
}
