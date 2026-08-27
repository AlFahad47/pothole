import { useCallback, useEffect, useState } from 'react'
import { db } from '../../lib/db/schema'
import { MAX_UPLOAD_ATTEMPTS } from '../../lib/db/queue'
import { syncPending, type SyncSummary } from '../../lib/sync/sync-service'

export interface SyncStatus {
  readonly pending: number
  readonly synced: number
  readonly stuck: number
  readonly storedImages: number
  readonly storedBytes: number
}

const EMPTY: SyncStatus = { pending: 0, synced: 0, stuck: 0, storedImages: 0, storedBytes: 0 }

/**
 * What the handset is still holding, and what it has handed over.
 *
 * Riders on metered data need to see this: an app that quietly hoards a
 * hundred unsent reports, or quietly spends their balance uploading them, is
 * one they will uninstall.
 */
export const useSyncStatus = () => {
  const [status, setStatus] = useState<SyncStatus>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [lastResult, setLastResult] = useState<SyncSummary | null>(null)

  const refresh = useCallback(async () => {
    const observations = await db.observations.toArray()
    const images = await db.images.toArray()

    setStatus({
      pending: observations.filter((o) => o.syncState === 'pending').length,
      synced: observations.filter((o) => o.syncState === 'synced').length,
      stuck: observations.filter(
        (o) => o.syncState === 'failed' && o.attempts >= MAX_UPLOAD_ATTEMPTS,
      ).length,
      storedImages: images.length,
      storedBytes: images.reduce((total, image) => total + image.bytes, 0),
    })
  }, [])

  const syncNow = useCallback(async () => {
    setBusy(true)
    try {
      setLastResult(await syncPending())
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [refresh])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { status, busy, lastResult, refresh, syncNow }
}
