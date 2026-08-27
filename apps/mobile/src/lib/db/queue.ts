import type { Observation } from '@gorto/core'
import { db, type QueuedObservation, type Trip } from './schema'

/** Give up on a record after this many failed uploads and surface it to the user. */
const MAX_UPLOAD_ATTEMPTS = 5

const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`

export const startTrip = async (): Promise<Trip> => {
  const trip: Trip = {
    id: newId(),
    startedAt: new Date().toISOString(),
    endedAt: null,
    distanceM: 0,
    observationCount: 0,
    syncState: 'pending',
  }

  await db.trips.add(trip)
  return trip
}

export const finishTrip = async (tripId: string, distanceM: number): Promise<void> => {
  const observationCount = await db.observations.where({ tripId }).count()

  await db.trips.update(tripId, {
    endedAt: new Date().toISOString(),
    distanceM,
    observationCount,
  })
}

/** Persist a detection before anything else can go wrong with it. */
export const enqueueObservation = async (
  observation: Observation,
  context: { tripId: string; modelId: string },
  image: Blob | null,
): Promise<void> => {
  const queued: QueuedObservation = {
    ...observation,
    tripId: context.tripId,
    modelId: context.modelId,
    syncState: 'pending',
    attempts: 0,
    remoteId: null,
  }

  await db.transaction('rw', db.observations, db.images, async () => {
    await db.observations.add(queued)

    if (image) {
      await db.images.add({
        id: newId(),
        observationId: observation.id,
        blob: image,
        bytes: image.size,
      })
    }
  })
}

/** Records still owed to the server, oldest first. */
export const pendingObservations = async (limit = 50): Promise<QueuedObservation[]> =>
  db.observations
    .where('syncState')
    .anyOf('pending', 'failed')
    .filter((o) => o.attempts < MAX_UPLOAD_ATTEMPTS)
    .limit(limit)
    .toArray()

export const markSynced = async (id: string, remoteId: string): Promise<void> => {
  await db.observations.update(id, { syncState: 'synced', remoteId })
}

export const markFailed = async (id: string, attempts: number): Promise<void> => {
  await db.observations.update(id, { syncState: 'failed', attempts: attempts + 1 })
}

/**
 * Give up-on reports another chance.
 *
 * A record is parked after MAX_UPLOAD_ATTEMPTS failures, which is right for a
 * genuinely bad payload and wrong for everything else: a misconfigured
 * firewall, a server that was down, or a rider who was out of coverage all
 * exhaust the retries and then silently discard real evidence of real road
 * damage. Nothing is deleted at that point, so the fix is simply to let the
 * rider ask again.
 */
export const retryFailedObservations = async (): Promise<number> => {
  const stuck = await db.observations
    .where('syncState')
    .equals('failed')
    .filter((o) => o.attempts >= MAX_UPLOAD_ATTEMPTS)
    .toArray()

  await Promise.all(
    stuck.map((o) => db.observations.update(o.id, { syncState: 'pending', attempts: 0 })),
  )

  return stuck.length
}

/** Free the storage a successfully uploaded image no longer needs. */
export const discardSyncedImages = async (): Promise<number> => {
  const synced = await db.observations.where('syncState').equals('synced').toArray()
  const ids = synced.map((o) => o.id)

  return db.images.where('observationId').anyOf(ids).delete()
}

export { MAX_UPLOAD_ATTEMPTS }
