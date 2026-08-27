import type { JoltEvent, Observation } from '../types'
import { MIN_PEAK_TO_PEAK_MS2 } from '../motion/jolt-detector'

/**
 * Floor for a confirmed strike.
 *
 * A jolt is physical evidence: the vehicle demonstrably fell into something.
 * The residual doubt is whether that something was a pothole rather than a
 * speed bump or a kerb, which is why this is not higher.
 */
const JOLT_FLOOR = 0.65

/** Ceiling, since a sensor alone can never fully rule out a speed bump. */
const JOLT_CEILING = 0.95

/** Jolt magnitude above the threshold needed to reach the ceiling, m/s2. */
const JOLT_RANGE_MS2 = 30

/**
 * Confidence that a felt strike was road damage.
 *
 * Scales with how hard the hit was: a violent jolt is very unlikely to be a
 * gently profiled speed bump.
 */
export const joltConfidence = (jolt: JoltEvent): number => {
  const excess = Math.max(0, jolt.peakToPeak - MIN_PEAK_TO_PEAK_MS2)
  const scaled = JOLT_FLOOR + (excess / JOLT_RANGE_MS2) * (JOLT_CEILING - JOLT_FLOOR)

  return Math.min(JOLT_CEILING, scaled)
}

/**
 * How sure we are an observation is a real defect, whichever sense found it.
 *
 * When the camera and the accelerometer agree, the stronger of the two wins
 * rather than an average: two independent senses concurring should never be
 * less convincing than either alone.
 */
export const observationConfidence = (observation: Observation): number => {
  const seen = observation.detection?.confidence ?? 0
  const felt = observation.jolt ? joltConfidence(observation.jolt) : 0

  return Math.max(seen, felt)
}
