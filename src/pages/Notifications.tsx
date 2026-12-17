import { Link } from 'react-router-dom';
import { Empty, Title, errorText } from '../components/ui';
import { formatDateTime } from '../domain/format';
import { useInstitute } from '../institute/InstituteState';
import { useState } from 'react';

export function Notifications() {
  const { loaded, notices, repository, refreshNotices, actor } = useInstitute();
  const [error, setError] = useState('');
  const unread = notices.filter((notice) => !notice.readAt);
  return (
    <>
      <Title>Notifications</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">In this institute</p>
          <h1>Notifications</h1>
        </div>
        {unread.length ? (
          <button
            className="btn quiet"
            type="button"
            onClick={() => {
              repository.markNotices(loaded.config, actor.email, 'all')
                .then(() => refreshNotices())
                .catch((caught) => setError(errorText(caught)));
            }}
          >
            Mark all read
          </button>
        ) : null}
      </div>
      {error ? <p className="error">{error}</p> : null}
      {notices.length === 0 ? <Empty title="No notifications yet">You will see a note here when an expense is submitted, reviewed, rejected, or reimbursed.</Empty> : (
        <div className="stack">
          {notices.map((notice) => (
            <article key={notice.id} className="note" style={{ opacity: notice.readAt ? 0.7 : 1 }}>
              <strong>{notice.title}</strong>
              <p>{notice.message}</p>
              <p className="fine">{formatDateTime(notice.at)}</p>
              {notice.expenseFileId ? <Link to={`/i/${loaded.folderId}/expenses/${notice.expenseFileId}`}>Open expense</Link> : null}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
