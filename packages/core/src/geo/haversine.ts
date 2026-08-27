import type { GeoPoint } from '../types'

/** Mean earth radius in metres (IUGG). */
const EARTH_RADIUS_M = 6_371_008.8

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180

/**
 * Great-circle distance between two coordinates, in metres.
 *
 * Accurate to well under a metre at the scales we care about (a few hundred
 * metres), which is far tighter than any phone GPS fix.
 */
export const haversineMetres = (a: GeoPoint, b: GeoPoint): number => {
  const deltaLat = toRadians(b.lat - a.lat)
  const deltaLon = toRadians(b.lon - a.lon)
  const latA = toRadians(a.lat)
  const latB = toRadians(b.lat)

  const chord =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLon / 2) ** 2

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(chord)))
}
