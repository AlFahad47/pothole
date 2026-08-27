import type { GeoPoint, Observation, ObservationCluster, Severity } from '../types'
import { SEVERITY_ORDER } from '../types'
import { observationConfidence } from '../detection/confidence'
import { haversineMetres } from './haversine'

/**
 * Smallest distance at which two sightings are treated as different potholes.
 *
 * A phone sampling at 4 fps from a moving bike sees the same hole several
 * times, metres apart. iWatchRoad uses 2.5 m with survey-grade GPS; phone GPS
 * in Dhaka is noisier, so the floor is wider.
 */
const BASE_MERGE_RADIUS_M = 10

/** Beyond this, a GPS fix is too vague to merge on and we keep sightings apart. */
const MAX_MERGE_RADIUS_M = 40

const worstOf = (a: Severity, b: Severity): Severity =>
  SEVERITY_ORDER.indexOf(a) >= SEVERITY_ORDER.indexOf(b) ? a : b

const centroidOf = (observations: readonly Observation[]): GeoPoint => ({
  lat: observations.reduce((sum, o) => sum + o.point.lat, 0) / observations.length,
  lon: observations.reduce((sum, o) => sum + o.point.lon, 0) / observations.length,
})

/**
 * How far apart two sightings may be and still count as one pothole.
 *
 * When the fixes are vague, trusting the reported accuracy avoids splitting a
 * single hole into a cloud of phantom reports.
 */
const mergeRadiusFor = (a: Observation, b: Observation): number => {
  const averageAccuracy = (a.gpsAccuracyM + b.gpsAccuracyM) / 2
  return Math.min(MAX_MERGE_RADIUS_M, Math.max(BASE_MERGE_RADIUS_M, averageAccuracy))
}

const toCluster = (members: readonly Observation[]): ObservationCluster => {
  const timestamps = members.map((o) => o.capturedAt).sort()

  return {
    id: `cluster:${members[0]?.id ?? 'empty'}`,
    point: centroidOf(members),
    severity: members.reduce<Severity>((worst, o) => worstOf(worst, o.severity), 'minor'),
    confidence: Math.max(...members.map(observationConfidence)),
    observationCount: members.length,
    observationIds: members.map((o) => o.id),
    firstSeenAt: timestamps[0] ?? '',
    lastSeenAt: timestamps[timestamps.length - 1] ?? '',
  }
}

/**
 * Collapse repeated sightings of the same physical pothole into one record.
 *
 * Greedy single-pass clustering: each observation joins the first open group
 * whose centre it falls within, otherwise it opens a new group. At the handful
 * of detections a single trip produces this is comfortably fast, and it keeps
 * the result stable and order-deterministic for offline replay.
 */
export const clusterObservations = (
  observations: readonly Observation[],
): readonly ObservationCluster[] => {
  const groups: Observation[][] = []

  for (const observation of observations) {
    const home = groups.find((members) => {
      const anchor = members[0]
      if (!anchor) return false
      return haversineMetres(centroidOf(members), observation.point) <=
        mergeRadiusFor(anchor, observation)
    })

    if (home) {
      home.push(observation)
    } else {
      groups.push([observation])
    }
  }

  return groups.map(toCluster)
}
