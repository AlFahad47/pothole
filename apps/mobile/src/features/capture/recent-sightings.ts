import { haversineMetres, type DamageLabel, type GeoPoint } from '@gorto/core'

/** Two hits of one class within this distance are the same hole, not two. */
const SAME_POTHOLE_RADIUS_M = 12

/** How long a sighting keeps suppressing repeats before it is forgotten. */
const MEMORY_MS = 60_000

interface Sighting {
  readonly label: DamageLabel
  readonly point: GeoPoint
  readonly at: number
}

/**
 * Stops one pothole being written to storage once per sampled frame.
 *
 * Clustering on the server would catch the duplicates eventually, but every
 * duplicate first costs a JPEG in local storage and a row to upload over
 * metered data. Cheaper to never record it.
 */
export class RecentSightings {
  #seen: Sighting[] = []

  /** True when this detection is a repeat of something already recorded. */
  isRepeat(label: DamageLabel, point: GeoPoint, now = Date.now()): boolean {
    this.#forget(now)

    return this.#seen.some(
      (sighting) =>
        sighting.label === label &&
        haversineMetres(sighting.point, point) <= SAME_POTHOLE_RADIUS_M,
    )
  }

  record(label: DamageLabel, point: GeoPoint, now = Date.now()): void {
    this.#seen = [...this.#seen, { label, point, at: now }]
  }

  clear(): void {
    this.#seen = []
  }

  #forget(now: number): void {
    this.#seen = this.#seen.filter((sighting) => now - sighting.at < MEMORY_MS)
  }
}

export { SAME_POTHOLE_RADIUS_M }
