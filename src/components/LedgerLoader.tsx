export function LedgerLoader({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? 'ledger-loader compact' : 'ledger-loader'} aria-hidden="true">
      <img src="./logo-mark.png" alt="" />
      <span className="ledger-flip">
        <span className="ledger-page" />
        <span className="ledger-page" />
        <span className="ledger-page" />
      </span>
    </span>
  );
}
