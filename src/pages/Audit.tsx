import { useEffect, useState } from 'react';
import { Banner, Empty, Loader, Title, errorText } from '../components/ui';
import { formatDateTime } from '../domain/format';
import { canManageInstitute } from '../domain/permissions';
import type { AuditEvent } from '../data/repository';
import { useInstitute } from '../institute/InstituteState';

export function Audit() {
  const { loaded, actor, repository } = useInstitute();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!canManageInstitute(actor.role)) return undefined;
    let cancelled = false;
    repository.listAudit(loaded.config).then((rows) => {
      if (!cancelled) setEvents(rows);
    }).catch((caught) => {
      if (!cancelled) setError(errorText(caught));
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [actor.role, loaded.config, repository]);
  if (!canManageInstitute(actor.role)) return <Banner tone="warn">The audit log is available to institute admins.</Banner>;
  return (
    <>
      <Title>Audit log</Title>
      <div className="page-head">
        <div>
          <p className="eyebrow">History</p>
          <h1>Audit log</h1>
          <p className="lede">Expense files are not deleted from Drive by this app. This list is the latest 80 events stored in the institute folder.</p>
        </div>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {loading ? <Loader label="Reading the audit folder…" /> : null}
      {!loading && events.length === 0 ? <Empty title="No audit events yet" /> : null}
      {!loading && events.length > 0 ? (
        <ol className="history">
          {events.map((event) => (
            <li key={event.id}>
              <strong>{event.action}</strong>
              <div>{event.summary}</div>
              <div className="fine">{event.actorName} · {event.actorEmail} · {formatDateTime(event.at)}</div>
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}
