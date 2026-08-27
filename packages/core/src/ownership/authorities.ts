import type { RoadClass } from '../types'

/** Road classes the Roads and Highways Department builds and maintains. */
export const RHD_ROAD_CLASSES: readonly RoadClass[] = ['national', 'regional', 'zilla']

/** Road classes the Local Government Engineering Department is answerable for. */
export const LGED_ROAD_CLASSES: readonly RoadClass[] = [
  'upazila',
  'union',
  'village_a',
  'village_b',
]

export const RHD_NAME = 'Roads and Highways Department'
export const LGED_NAME = 'Local Government Engineering Department'

/**
 * Furthest a matched road segment may sit from the pothole before the match is
 * treated as meaningless. Bangladesh road centrelines plus phone GPS drift
 * rarely exceed this on a road the rider was actually travelling.
 */
export const MAX_ROAD_MATCH_DISTANCE_M = 60

/** Confidence assigned when only the administrative boundary is known. */
export const AREA_ONLY_CONFIDENCE = 0.4

/** Share of confidence that decays with distance from the matched centreline. */
const DISTANCE_CONFIDENCE_WEIGHT = 0.7

/** Confidence in a road match, highest on the centreline and falling with distance. */
export const confidenceForDistance = (distanceM: number): number => {
  const decay = Math.min(1, Math.max(0, distanceM) / MAX_ROAD_MATCH_DISTANCE_M)
  return 1 - decay * DISTANCE_CONFIDENCE_WEIGHT
}
