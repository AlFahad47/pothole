import type { Pothole } from './api'

const taka = (amount: number | null): string =>
  amount === null ? '—' : `৳ ${amount.toLocaleString('en-BD', { maximumFractionDigits: 0 })}`

const asDate = (value: string | null): string =>
  value ? new Date(value).toLocaleDateString('en-GB') : '—'

interface Props {
  readonly pothole: Pothole
  readonly onClose: () => void
}

/**
 * The accountability view for one pothole.
 *
 * Every line is a fact traceable to a row: the road from the centreline match,
 * the authority from the road class, the contract from the public e-GP record.
 * Named individuals are deliberately absent — the app makes verifiable claims
 * about institutions and contracts, not accusations against people.
 */
export const DetailPanel = ({ pothole, onClose }: Props) => {
  const contract = pothole.contract

  return (
    <aside className="panel">
      <button className="panel__close" onClick={onClose} aria-label="Close">
        ×
      </button>

      <span className={`pill pill--${pothole.severity}`}>{pothole.severity}</span>
      <h2>{pothole.road_name ?? 'Unnamed road'}</h2>
      {pothole.road_code && <p className="muted">Road code {pothole.road_code}</p>}

      <dl>
        <dt>দায়িত্বপ্রাপ্ত সংস্থা · Responsible</dt>
        <dd>
          {pothole.authority_name ?? 'Not determined'}
          <span className="muted">
            {' '}
            ({Math.round(pothole.authority_confidence * 100)}% confidence)
          </span>
        </dd>

        <dt>Sightings</dt>
        <dd>
          {pothole.observation_count} from {pothole.device_count} devices · first seen{' '}
          {asDate(pothole.first_seen_at)}
        </dd>

        <dt>Status</dt>
        <dd>{pothole.status}</dd>
      </dl>

      {contract ? (
        <section className="contract">
          <h3>সরকারি কাজের রেকর্ড · Public works record</h3>
          <p className="contract__title">{contract.title}</p>
          <dl>
            <dt>Contractor</dt>
            <dd>{contract.contractor_name ?? '—'}</dd>
            <dt>Procuring entity</dt>
            <dd>{contract.procuring_entity ?? '—'}</dd>
            <dt>Tender</dt>
            <dd>
              {contract.tender_id ?? '—'}
              {contract.package_no ? ` / ${contract.package_no}` : ''}
            </dd>
            <dt>Contract value</dt>
            <dd>{taka(contract.contract_value_bdt)}</dd>
            <dt>Awarded</dt>
            <dd>{asDate(contract.awarded_on)}</dd>
          </dl>

          {contract.under_defect_liability ? (
            <p className="warranty warranty--active">
              ত্রুটি দায় সময়সীমা চলছে — {asDate(contract.defect_liability_until)} পর্যন্ত।
              <br />
              Inside the defect liability period until{' '}
              {asDate(contract.defect_liability_until)}: the contractor is obliged to repair
              this at their own cost.
            </p>
          ) : (
            <p className="warranty">
              Defect liability period ended {asDate(contract.defect_liability_until)}.
            </p>
          )}

          {contract.source_url && (
            <a href={contract.source_url} target="_blank" rel="noreferrer noopener">
              Verify on the e-GP portal →
            </a>
          )}
        </section>
      ) : (
        <p className="muted">
          No public works contract has been matched to this road segment yet.
        </p>
      )}
    </aside>
  )
}
