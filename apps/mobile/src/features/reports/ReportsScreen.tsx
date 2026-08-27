import { useEffect, useState } from 'react'
import { clusterObservations, type ObservationCluster } from '@gorto/core'
import { db } from '../../lib/db/schema'

/**
 * Everything captured on this handset, with repeat sightings merged.
 *
 * Clustering happens again on the server across all users; doing it here too
 * means the rider sees an honest count before anything is uploaded.
 */
export const ReportsScreen = () => {
  const [clusters, setClusters] = useState<readonly ObservationCluster[]>([])
  const [pending, setPending] = useState(0)

  useEffect(() => {
    void (async () => {
      const stored = await db.observations.orderBy('capturedAt').reverse().toArray()
      setClusters(clusterObservations(stored))
      setPending(stored.filter((o) => o.syncState !== 'synced').length)
    })()
  }, [])

  return (
    <div className="screen">
      <h1 className="screen__title">আপনার রিপোর্ট</h1>
      <p className="screen__subtitle">
        {clusters.length} pothole{clusters.length === 1 ? '' : 's'} found · {pending} waiting to
        upload
      </p>

      {clusters.length === 0 && (
        <p className="notice">
          এখনও কিছু পাওয়া যায়নি। একটি যাত্রা শুরু করুন।
          <br />
          Nothing found yet. Start a trip to begin detecting.
        </p>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        {clusters.map((cluster) => (
          <div key={cluster.id} className="card">
            <span className={`pill pill--${cluster.severity}`}>{cluster.severity}</span>{' '}
            {cluster.point.lat.toFixed(5)}, {cluster.point.lon.toFixed(5)}
            <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 4 }}>
              {cluster.observationCount} sighting{cluster.observationCount === 1 ? '' : 's'} ·{' '}
              {new Date(cluster.firstSeenAt).toLocaleString('en-GB')}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
