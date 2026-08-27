import Dexie, { type EntityTable } from 'dexie'
import type { Observation } from '@gorto/core'

/** Where a record has got to on its way to the server. */
export type SyncState = 'pending' | 'syncing' | 'synced' | 'failed'

/** One capture session, from tapping Start to tapping Stop. */
export interface Trip {
  id: string
  startedAt: string
  endedAt: string | null
  distanceM: number
  observationCount: number
  syncState: SyncState
}

/** A detection held on the handset until it can be uploaded. */
export interface QueuedObservation extends Observation {
  tripId: string
  modelId: string
  syncState: SyncState
  attempts: number
  /** Server id once accepted, so retries stay idempotent. */
  remoteId: string | null
}

/** The captured still, kept apart from the row so lists stay cheap to read. */
export interface StoredImage {
  id: string
  observationId: string
  blob: Blob
  bytes: number
}

/**
 * On-device store.
 *
 * Everything is written locally first and uploaded later. Mobile data in
 * Bangladesh is metered and coverage outside cities is patchy, so a trip must
 * survive being captured entirely offline.
 */
export class GortoDatabase extends Dexie {
  trips!: EntityTable<Trip, 'id'>
  observations!: EntityTable<QueuedObservation, 'id'>
  images!: EntityTable<StoredImage, 'id'>

  constructor() {
    super('gorto')
    this.version(1).stores({
      trips: 'id, startedAt, syncState',
      observations: 'id, tripId, syncState, capturedAt',
      images: 'id, observationId',
    })
  }
}

export const db = new GortoDatabase()
