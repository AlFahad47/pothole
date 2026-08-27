import { useCallback, useEffect, useRef, useState } from 'react'
import { JoltDetector, type JoltEvent, type Observation } from '@gorto/core'
import type { GeoTracker } from '../../lib/geo/tracker'
import { MIN_USABLE_ACCURACY_M } from '../../lib/geo/tracker'
import type { MotionSensor } from '../../lib/motion/motion-sensor'
import { enqueueObservation } from '../../lib/db/queue'
import type { FrameBuffer } from './frame-buffer'

/**
 * How recently the camera must have seen a defect for a strike to count as
 * confirmed by both senses.
 *
 * Generous, because the camera samples at 4 fps and sees the hole roughly a
 * second before the wheel reaches it.
 */
const FUSION_WINDOW_MS = 2000

const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `jolt-${Date.now()}-${Math.random().toString(36).slice(2)}`

interface Args {
  readonly sensor: MotionSensor
  readonly tracker: GeoTracker
  readonly frames: FrameBuffer
  readonly tripId: string | null
  readonly active: boolean
  /** Timestamp of the last camera detection, for cross-sensor confirmation. */
  readonly lastVisionAt: React.RefObject<number | null>
}

/**
 * Reports potholes the vehicle actually hit.
 *
 * This is the complement to the camera, not a replacement. Vision struggles to
 * resolve a small dark shape at distance and misses most potholes; a strike is
 * unambiguous and needs no light, so the two together cover far more road than
 * either alone. It also catches the ones that matter most — the holes deep
 * enough to be felt are the ones that break wheels and throw riders.
 */
export const useJoltDetection = ({
  sensor,
  tracker,
  frames,
  tripId,
  active,
  lastVisionAt,
}: Args) => {
  const detectorRef = useRef(new JoltDetector())
  const [strikes, setStrikes] = useState<readonly JoltEvent[]>([])
  const [skippedNoFix, setSkippedNoFix] = useState(0)

  const record = useCallback(
    async (jolt: JoltEvent) => {
      if (!tripId) return

      const fix = tracker.latest
      if (!fix || fix.accuracyM > MIN_USABLE_ACCURACY_M) {
        setSkippedNoFix((count) => count + 1)
        return
      }

      const seenRecently =
        lastVisionAt.current !== null && jolt.at - lastVisionAt.current <= FUSION_WINDOW_MS

      // By the time the jolt lands the hole is under the vehicle, so the
      // useful photo was taken a moment earlier.
      const evidence = frames.forJolt(jolt.at)

      const observation: Observation = {
        id: newId(),
        point: fix.point,
        gpsAccuracyM: fix.accuracyM,
        capturedAt: new Date().toISOString(),
        speedKmh: jolt.speedKmh,
        severity: jolt.severity,
        detection: null,
        jolt,
        source: seenRecently ? 'fused' : 'motion',
        imageRef: null,
      }

      await enqueueObservation(
        observation,
        { tripId, modelId: 'jolt-detector-v1' },
        evidence?.blob ?? null,
      )
      setStrikes((current) => [jolt, ...current])
    },
    [frames, lastVisionAt, tracker, tripId],
  )

  useEffect(() => {
    if (!active) {
      detectorRef.current.reset()
      return
    }

    const detector = detectorRef.current

    return sensor.subscribe((sample) => {
      const jolt = detector.push(sample, tracker.latest?.speedKmh ?? null)
      if (jolt) void record(jolt)
    })
  }, [active, record, sensor, tracker])

  return { strikes, skippedNoFix, sampleCount: sensor.sampleCount }
}
