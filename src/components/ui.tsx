import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { beginPageLoad, endPageLoad, pageLoadCount, pendingCount, showApiLoader, subscribePending } from '../lib/pending';
import { STATUS_LABEL, type ExpenseStatus } from '../domain/types';
import { LedgerLoader } from './LedgerLoader';

export function Loader({ label }: { label: string }) {
  useEffect(() => {
    beginPageLoad();
    return () => endPageLoad();
  }, []);
  return (
    <div className="loading" role="status" aria-live="polite">
      <LedgerLoader />
      <span>{label}</span>
    </div>
  );
}

export function ApiLoader() {
  const pending = useSyncExternalStore(subscribePending, pendingCount);
  const pageLoads = useSyncExternalStore(subscribePending, pageLoadCount);
  if (!showApiLoader(pending, pageLoads)) return null;
  return (
    <div className="api-loader" role="status" aria-live="polite" aria-label="Loading">
      <div className="spinner-card">
        <LedgerLoader compact />
        <span>Please wait…</span>
      </div>
    </div>
  );
}

export function Title({ children }: { children: string }) {
  useEffect(() => {
    document.title = `${children} · Finance Handler`;
    return () => {
      document.title = 'Finance Handler';
    };
  }, [children]);
  return null;
}

export function StatusBadge({ status, partial = false }: { status: ExpenseStatus; partial?: boolean }) {
  const tone = status === 'IN_REVIEW' ? 'review' : status === 'REIMBURSED' ? 'paid' : status === 'REJECTED' ? 'rejected' : status === 'NEEDS_INFORMATION' ? 'info' : 'pending';
  return <span className={`badge ${tone}`}>{partial ? 'Partial reimbursement' : STATUS_LABEL[status]}</span>;
}

export function Banner({ tone = 'ok', children }: { tone?: 'ok' | 'warn' | 'bad'; children: ReactNode }) {
  return <div className={tone === 'ok' ? 'banner' : `banner ${tone}`}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error ? <small className="error">{error}</small> : null}
    </label>
  );
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="split">
          <h2>{title}</h2>
          <button className="btn quiet small" type="button" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
