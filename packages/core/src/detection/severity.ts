import type { BoundingBox, Severity } from '../types'

/**
 * Severity bands, as a fraction of the frame the defect occupies.
 *
 * The app asks riders to mount the phone at a fixed height and angle, which
 * keeps the mapping between apparent size and real size roughly stable. This
 * is a calibrated heuristic, not a measurement: field calibration per device
 * class is tracked in docs/architecture.md.
 */
const MODERATE_AREA_RATIO = 0.008
const SEVERE_AREA_RATIO = 0.03
const CRITICAL_AREA_RATIO = 0.08

/**
 * Below this confidence the model is probably looking at a shadow, a patch or
 * a manhole cover, so we refuse to escalate however large the box is.
 */
const TRUSTED_CONFIDENCE = 0.5
const UNTRUSTED_CEILING: Severity = 'moderate'

const bandFor = (areaRatio: number): Severity => {
  if (areaRatio >= CRITICAL_AREA_RATIO) return 'critical'
  if (areaRatio >= SEVERE_AREA_RATIO) return 'severe'
  if (areaRatio >= MODERATE_AREA_RATIO) return 'moderate'
  return 'minor'
}

const capAt = (severity: Severity, ceiling: Severity): Severity => {
  const order: readonly Severity[] = ['minor', 'moderate', 'severe', 'critical']
  return order.indexOf(severity) > order.indexOf(ceiling) ? ceiling : severity
}

/**
 * Rate how bad a detected defect is, from its apparent size and how sure the
 * model is that it is a defect at all.
 */
export const scoreSeverity = (bbox: BoundingBox, confidence: number): Severity => {
  const areaRatio = Math.max(0, bbox.width) * Math.max(0, bbox.height)
  const band = bandFor(areaRatio)

  return confidence < TRUSTED_CONFIDENCE ? capAt(band, UNTRUSTED_CEILING) : band
}
