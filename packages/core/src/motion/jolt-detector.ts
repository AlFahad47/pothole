import type { AccelSample, JoltEvent, Severity } from '../types'
import { GravityEstimator, linearAcceleration, verticalComponent } from './gravity'

/**
 * Window over which a strike is measured, in milliseconds.
 *
 * A pothole is a drop followed by a slam against the far edge — the pair
 * completes in well under a quarter second at road speed. A longer window
 * would start merging separate holes; a shorter one can miss the rebound.
 */
const WINDOW_MS = 250

/**
 * Below this speed, jolts are not road damage.
 *
 * Setting the phone down, a bump at walking pace, or handling it at a traffic
 * light all produce large accelerations. None of them are potholes.
 */
const MIN_SPEED_KMH = 8

/**
 * Quiet period after a strike.
 *
 * The rear wheel hits the same hole a fraction of a second after the front
 * one, and the suspension rings afterwards. Without this, one pothole is
 * reported two or three times.
 */
const REFRACTORY_MS = 1200

/** Vertical swing below this is ordinary road texture, not a defect. */
const MIN_PEAK_TO_PEAK_MS2 = 5.5

/**
 * Speed used to normalise the jolt.
 *
 * Impact severity rises with speed for the same hole, so the raw jolt
 * describes the ride rather than the road. Dividing by speed relative to a
 * reference makes the score comparable between a slow rickshaw and a fast car.
 *
 * This is a defensible heuristic, not physics — field calibration against
 * measured pothole depths is tracked in services/ml/README.md.
 */
const REFERENCE_SPEED_KMH = 30

/** Roughness thresholds, in speed-normalised m/s². */
const MODERATE_ROUGHNESS = 7
const SEVERE_ROUGHNESS = 11
const CRITICAL_ROUGHNESS = 16

const severityFor = (roughness: number): Severity => {
  if (roughness >= CRITICAL_ROUGHNESS) return 'critical'
  if (roughness >= SEVERE_ROUGHNESS) return 'severe'
  if (roughness >= MODERATE_ROUGHNESS) return 'moderate'
  return 'minor'
}

interface WindowSample {
  readonly vertical: number
  readonly at: number
}

/**
 * Detects potholes from the jolt they deliver, rather than from their look.
 *
 * This complements the camera instead of replacing it. Vision has to resolve a
 * small dark shape at distance and misses most of them; the accelerometer only
 * has to notice that the vehicle was struck, which is exactly the subset of
 * potholes that actually damage vehicles and injure riders. It also works at
 * night, in rain and in dust, where the camera cannot.
 */
export class JoltDetector {
  readonly #gravity = new GravityEstimator()
  #window: WindowSample[] = []
  #lastEventAt = Number.NEGATIVE_INFINITY

  /**
   * Feed one accelerometer sample.
   *
   * Returns a jolt event when this sample completes a pothole strike, and null
   * otherwise — which is almost always.
   */
  push(sample: AccelSample, speedKmh: number | null): JoltEvent | null {
    const gravity = this.#gravity.update(sample)
    if (gravity === null) return null

    const vertical = verticalComponent(linearAcceleration(sample, gravity), gravity)

    this.#window = [
      ...this.#window.filter((entry) => sample.at - entry.at <= WINDOW_MS),
      { vertical, at: sample.at },
    ]

    if (speedKmh === null || speedKmh < MIN_SPEED_KMH) return null
    if (sample.at - this.#lastEventAt < REFRACTORY_MS) return null
    if (this.#window.length < 3) return null

    const verticals = this.#window.map((entry) => entry.vertical)
    const peakToPeak = Math.max(...verticals) - Math.min(...verticals)
    if (peakToPeak < MIN_PEAK_TO_PEAK_MS2) return null

    this.#lastEventAt = sample.at
    const roughness = peakToPeak / (speedKmh / REFERENCE_SPEED_KMH)

    return {
      peakToPeak,
      roughness,
      severity: severityFor(roughness),
      speedKmh,
      at: sample.at,
    }
  }

  /** Forget accumulated state, e.g. when a trip ends. */
  reset(): void {
    this.#gravity.reset()
    this.#window = []
    this.#lastEventAt = Number.NEGATIVE_INFINITY
  }
}

export { MIN_SPEED_KMH, MIN_PEAK_TO_PEAK_MS2, REFRACTORY_MS }
