export function LedgerLoader({ compact = false }: { compact?: boolean }) {
  return (
    <span className={compact ? 'ledger-loader compact' : 'ledger-loader'} aria-hidden="true">
      <img src="./logo-mark.png" alt="" />
      <span className="ledger-beat">
        <img src="./logo-rupee.png" alt="" />
        <img className="ledger-beat-gold" src="./logo-rupee-gold.png" alt="" />
      </span>
    </span>
  );
}
