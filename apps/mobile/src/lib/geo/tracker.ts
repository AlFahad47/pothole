import { Geolocation, type Position } from '@capacitor/geolocation'
import type { GeoPoint } from '@gorto/core'

export interface Fix {
  readonly point: GeoPoint
  readonly accuracyM: number
  readonly speedKmh: number | null
  readonly at: string
}

export type FixListener = (fix: Fix) => void

/** Fixes vaguer than this are not worth attaching a pothole to. */
export const MIN_USABLE_ACCURACY_M = 50

const METRES_PER_SECOND_TO_KMH = 3.6

const toFix = (position: Position): Fix => ({
  point: { lat: position.coords.latitude, lon: position.coords.longitude },
  accuracyM: position.coords.accuracy,
  speedKmh:
    position.coords.speed === null || position.coords.speed === undefined
      ? null
      : position.coords.speed * METRES_PER_SECOND_TO_KMH,
  at: new Date(position.timestamp).toISOString(),
})

/**
 * Continuous position feed for a capture session.
 *
 * Capacitor's Geolocation plugin is used rather than `navigator.geolocation`
 * so permission prompts and background behaviour are consistent across
 * Android and iOS.
 */
export class GeoTracker {
  #watchId: string | null = null
  #latest: Fix | null = null
  #listeners = new Set<FixListener>()

  get latest(): Fix | null {
    return this.#latest
  }

  async start(): Promise<void> {
    if (this.#watchId) return

    const permission = await Geolocation.requestPermissions()
    if (permission.location === 'denied') {
      throw new Error('Location permission is required to place potholes on the map.')
    }

    this.#watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 10_000 },
      (position, error) => {
        if (error || !position) return
        const fix = toFix(position)
        this.#latest = fix
        this.#listeners.forEach((listener) => listener(fix))
      },
    )
  }

  async stop(): Promise<void> {
    if (!this.#watchId) return
    await Geolocation.clearWatch({ id: this.#watchId })
    this.#watchId = null
  }

  subscribe(listener: FixListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}
