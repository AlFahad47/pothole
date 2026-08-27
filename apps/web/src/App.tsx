import { useCallback, useState } from 'react'
import { PotholeMap } from './PotholeMap'
import { DetailPanel } from './DetailPanel'
import { fetchPothole, type Pothole } from './api'

export const App = () => {
  const [selected, setSelected] = useState<Pothole | null>(null)
  const [count, setCount] = useState(0)

  /**
   * Show the map row straight away, then replace it with the full record.
   *
   * The map endpoint deliberately omits contract data — joining procurement
   * rows for every marker in a viewport would be wasteful — so the contractor
   * and defect-liability details have to be fetched per pothole.
   */
  const select = useCallback((summary: Pothole) => {
    setSelected(summary)
    void fetchPothole(summary.id)
      .then((full) => setSelected((current) => (current?.id === full.id ? full : current)))
      .catch(() => {
        /* Keep the summary on screen; it is still accurate, just thinner. */
      })
  }, [])

  return (
    <div className="shell">
      <header className="header">
        <div>
          <h1>গর্ত ম্যাপ</h1>
          <p className="muted">Bangladesh Pothole Map · {count} in view</p>
        </div>
        <p className="muted small">
          Potholes confirmed by two or more independent devices, matched to the road
          authority and public works contract responsible.
        </p>
      </header>

      <main className="main">
        <PotholeMap onSelect={select} onCountChange={setCount} />
        {selected && <DetailPanel pothole={selected} onClose={() => setSelected(null)} />}
      </main>
    </div>
  )
}
