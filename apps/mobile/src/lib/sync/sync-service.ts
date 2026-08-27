import { Network } from '@capacitor/network'
import { Preferences } from '@capacitor/preferences'
import { uploadObservation } from '../api/client'
import { db } from '../db/schema'
import { markFailed, markSynced, pendingObservations } from '../db/queue'

const WIFI_ONLY_KEY = 'gorto.wifiOnlyUploads'

/** Uploads pause this long after a failure before the queue is tried again. */
const BACKOFF_MS = 30_000

/**
 * Mobile data is metered and expensive for most riders here, so photo uploads
 * default to WiFi only. Riders can opt in to mobile data in settings.
 */
export const isWifiOnly = async (): Promise<boolean> =>
  (await Preferences.get({ key: WIFI_ONLY_KEY })).value !== 'false'

export const setWifiOnly = async (enabled: boolean): Promise<void> => {
  await Preferences.set({ key: WIFI_ONLY_KEY, value: String(enabled) })
}

const canUploadNow = async (): Promise<boolean> => {
  const status = await Network.getStatus()
  if (!status.connected) return false

  return (await isWifiOnly()) ? status.connectionType === 'wifi' : true
}

export interface SyncSummary {
  readonly uploaded: number
  readonly failed: number
  readonly skipped: boolean
}

/**
 * Drain the offline queue.
 *
 * Records are uploaded one at a time on purpose: a rider on a weak edge
 * connection is better served by a few reports getting through than by a
 * parallel burst that times out together.
 */
export const syncPending = async (): Promise<SyncSummary> => {
  if (!(await canUploadNow())) return { uploaded: 0, failed: 0, skipped: true }

  const queue = await pendingObservations()
  let uploaded = 0
  let failed = 0

  for (const observation of queue) {
    try {
      const stored = await db.images.where({ observationId: observation.id }).first()
      const result = await uploadObservation(observation, stored?.blob ?? null)
      await markSynced(observation.id, result.id)
      uploaded += 1
    } catch {
      await markFailed(observation.id, observation.attempts)
      failed += 1
      break
    }
  }

  return { uploaded, failed, skipped: false }
}

/** Retry whenever the handset regains a usable connection. */
export const startAutoSync = (): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null

  const run = async () => {
    const summary = await syncPending()
    if (summary.failed > 0) timer = setTimeout(() => void run(), BACKOFF_MS)
  }

  const handle = Network.addListener('networkStatusChange', (status) => {
    if (status.connected) void run()
  })

  void run()

  return () => {
    if (timer) clearTimeout(timer)
    void handle.then((listener) => listener.remove())
  }
}
