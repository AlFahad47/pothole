import type { AdminArea, AuthorityAssignment, RoadSegmentMatch } from '../types'
import {
  AREA_ONLY_CONFIDENCE,
  LGED_NAME,
  LGED_ROAD_CLASSES,
  MAX_ROAD_MATCH_DISTANCE_M,
  RHD_NAME,
  RHD_ROAD_CLASSES,
  confidenceForDistance,
} from './authorities'

/**
 * A match is only evidence of anything if it is close enough to be the road
 * the rider was actually on.
 */
const isUsable = (match: RoadSegmentMatch | null): match is RoadSegmentMatch =>
  match !== null && match.distanceM <= MAX_ROAD_MATCH_DISTANCE_M

const describeRoad = (match: RoadSegmentMatch): string =>
  match.roadCode ? `${match.roadName ?? 'road'} (${match.roadCode})` : match.roadName ?? 'this road'

/**
 * Decide which body in Bangladesh must fix a given pothole.
 *
 * Ownership is split three ways here, unlike in single-agency countries, so a
 * complaint sent to the wrong desk is simply closed. Precedence runs:
 *
 *   1. An RHD-classed road is RHD's, even where it runs through a city.
 *   2. An LGED-classed road is LGED's, wherever it is.
 *   3. Otherwise the local body that governs the ground: city corporation,
 *      then pourashava.
 *   4. Failing all of that, we say so rather than guessing.
 *
 * Explicit road class outranks the administrative boundary, because a road's
 * class is a statement of who built and owns it, while a boundary is only a
 * statement of where it happens to lie.
 */
export const resolveAuthority = (
  match: RoadSegmentMatch | null,
  area: AdminArea,
): AuthorityAssignment => {
  const road = isUsable(match) ? match : null
  const roadIdentity = {
    roadName: road?.roadName ?? null,
    roadCode: road?.roadCode ?? null,
    roadClass: road?.roadClass ?? null,
  }

  if (road && RHD_ROAD_CLASSES.includes(road.roadClass)) {
    return {
      ...roadIdentity,
      authority: 'RHD',
      authorityName: RHD_NAME,
      confidence: confidenceForDistance(road.distanceM),
      reason: `${describeRoad(road)} is a ${road.roadClass} highway, maintained by ${RHD_NAME}.`,
    }
  }

  if (road && LGED_ROAD_CLASSES.includes(road.roadClass)) {
    return {
      ...roadIdentity,
      authority: 'LGED',
      authorityName: LGED_NAME,
      confidence: confidenceForDistance(road.distanceM),
      reason: `${describeRoad(road)} is an ${road.roadClass.replace('_', ' ')} road, maintained by ${LGED_NAME}.`,
    }
  }

  if (area.cityCorporation) {
    return {
      ...roadIdentity,
      authority: 'CITY_CORPORATION',
      authorityName: area.cityCorporation,
      confidence: AREA_ONLY_CONFIDENCE,
      reason: `This street falls inside ${area.cityCorporation}, which maintains city roads other than national highways.`,
    }
  }

  if (area.pourashava) {
    return {
      ...roadIdentity,
      authority: 'POURASHAVA',
      authorityName: area.pourashava,
      confidence: AREA_ONLY_CONFIDENCE,
      reason: `This street falls inside ${area.pourashava}, which maintains municipal roads.`,
    }
  }

  return {
    ...roadIdentity,
    authority: 'UNKNOWN',
    authorityName: null,
    confidence: 0,
    reason: 'No road segment or local body could be matched to this location.',
  }
}
