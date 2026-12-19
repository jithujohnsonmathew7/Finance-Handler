export function LedgerLoader() {
  return (
    <span className="ledger-loader" aria-hidden="true">
      <img src="./logo-loader.png" alt="" />
      <span className="ledger-beat">
        <img src="./logo-rupee.png" alt="" />
        <img className="ledger-beat-gold" src="./logo-rupee-gold.png" alt="" />
      </span>
    </span>
  );
}
