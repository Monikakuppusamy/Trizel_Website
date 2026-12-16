/**
 * Section 8 of the LR on the detail screen: its insurance cover (#430, 1A-LR-003 AC-1, 1A-LR-014).
 *
 * The lorry receipt has printed this since dom109; the screen now shows the same facts. Who arranges
 * the cover is not stored yet (#435), so it is not shown. Kept in its own file, importing nothing from
 * the desk shell, so tests/insuranceCard.test.ts can render it without a browser. The policy number is
 * an identifier, so it is set in `.mono`, as `Ident` does.
 */
import { lrInsuranceView, type LrInsuranceFields } from './lrInsurance';

export function InsuranceCard({ lr }: { lr: LrInsuranceFields }) {
  const ins = lrInsuranceView(lr);
  return (
    <div className="card" data-testid="insurance">
      <div className="card-head"><h3>Insurance</h3></div>
      {!ins.insured ? <div className="empty" data-testid="insurance-none">{ins.statement}</div> : (
        <div className="card-body">
          <dl className="dl">
            <dt>Cover</dt><dd data-testid="insurance-cover">Insured</dd>
            <dt>Insurer</dt><dd data-testid="insurance-insurer">{ins.insurer}</dd>
            <dt>Policy / cover note</dt>
            <dd data-testid="insurance-policy">{ins.policyNumber ? <span className="mono">{ins.policyNumber}</span> : '—'}</dd>
            <dt>Insured value</dt><dd className="num" data-testid="insurance-value">{ins.insuredValue}</dd>
          </dl>
        </div>
      )}
    </div>
  );
}
