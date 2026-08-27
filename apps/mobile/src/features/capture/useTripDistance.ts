import { useEffect, useRef, useState } from 'react'
import { haversineMetres, type GeoPoint } from '@gorto/core'
import { MIN_USABLE_ACCURACY_M, type GeoTracker } from '../../lib/geo/tracker'

/**
 * Jumps larger than this between consecutive fixes are GPS glitches, not
 * travel. At a 1 Hz fix rate a vehicle would have to be doing 720 km/h.
 */
const MAX_PLAUSIBLE_STEP_M = 200

/** Movement below this is receiver noise while stationary, not distance. */
const MIN_MEANINGFUL_STEP_M = 3

/**
 * Distance covered during a capture session.
 *
 * Used to report road kilometres surveyed, which is what turns a pile of
 * pothole pins into a defensible claim about a stretch of road: "12 potholes
 * over 4 km" says something that "12 potholes" does not.
 */
export const useTripDistance = (tracker: GeoTracker, active: boolean) => {
  const previousRef = useRef<GeoPoint | null>(null)
  const [distanceM, setDistanceM] = useState(0)

  useEffect(() => {
    if (!active) {
      previousRef.current = null
      return
    }

    return tracker.subscribe((fix) => {
      if (fix.accuracyM > MIN_USABLE_ACCURACY_M) return

      const previous = previousRef.current
      previousRef.current = fix.point
      if (!previous) return

      const step = haversineMetres(previous, fix.point)
      if (step < MIN_MEANINGFUL_STEP_M || step > MAX_PLAUSIBLE_STEP_M) return

      setDistanceM((total) => total + step)
    })
  }, [tracker, active])

  useEffect(() => {
    if (!active) setDistanceM(0)
  }, [active])

  return distanceM
}
