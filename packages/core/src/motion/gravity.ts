import type { AccelSample, Vector3 } from '../types'

/**
 * How strongly the gravity estimate resists change.
 *
 * Gravity is the only sustained acceleration a vehicle experiences, so a slow
 * low-pass filter separates it from road jolts. Too low and potholes leak into
 * the estimate and cancel themselves out; too high and it cannot follow a
 * phone being re-seated in its mount.
 */
const SMOOTHING = 0.92

/**
 * Samples needed before the estimate is trustworthy.
 *
 * At ~60 Hz this is about half a second. Reporting jolts before the filter has
 * settled would turn the act of picking the phone up into a pothole.
 */
const SETTLING_SAMPLES = 30

/** Tracks which way is down, so "vertical" survives any mounting angle. */
export class GravityEstimator {
  #estimate: Vector3 | null = null
  #samples = 0

  /** The current gravity vector, or null until the filter has settled. */
  get vector(): Vector3 | null {
    return this.#samples >= SETTLING_SAMPLES ? this.#estimate : null
  }

  get settled(): boolean {
    return this.#samples >= SETTLING_SAMPLES
  }

  update(sample: AccelSample): Vector3 | null {
    this.#samples += 1

    this.#estimate =
      this.#estimate === null
        ? { x: sample.x, y: sample.y, z: sample.z }
        : {
            x: SMOOTHING * this.#estimate.x + (1 - SMOOTHING) * sample.x,
            y: SMOOTHING * this.#estimate.y + (1 - SMOOTHING) * sample.y,
            z: SMOOTHING * this.#estimate.z + (1 - SMOOTHING) * sample.z,
          }

    return this.vector
  }

  reset(): void {
    this.#estimate = null
    this.#samples = 0
  }
}

const magnitude = (v: Vector3): number => Math.sqrt(v.x ** 2 + v.y ** 2 + v.z ** 2)

/**
 * Motion along the gravity axis, in m/s².
 *
 * Projecting onto gravity rather than reading a fixed axis is what makes the
 * detector mount-agnostic — and it discards braking and cornering for free,
 * since those are perpendicular to gravity.
 */
export const verticalComponent = (linear: Vector3, gravity: Vector3): number => {
  const length = magnitude(gravity)
  if (length === 0) return 0

  return (linear.x * gravity.x + linear.y * gravity.y + linear.z * gravity.z) / length
}

/** Acceleration with gravity removed. */
export const linearAcceleration = (sample: AccelSample, gravity: Vector3): Vector3 => ({
  x: sample.x - gravity.x,
  y: sample.y - gravity.y,
  z: sample.z - gravity.z,
})
