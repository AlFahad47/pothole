import { useCallback, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_DETECTOR_OPTIONS,
  scoreSeverity,
  type Observation,
  type PotholeDetector,
  type RawDetection,
} from '@gorto/core'
import type { GeoTracker } from '../../lib/geo/tracker'
import { MIN_USABLE_ACCURACY_M } from '../../lib/geo/tracker'
import { enqueueObservation } from '../../lib/db/queue'
import { RecentSightings } from './recent-sightings'
import type { FrameBuffer } from './frame-buffer'

/** JPEG quality for the evidence still. Small enough for metered uploads. */
const EVIDENCE_QUALITY = 0.7

const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `obs-${Date.now()}-${Math.random().toString(36).slice(2)}`

const grabFrame = (video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean => {
  if (!video.videoWidth) return false

  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
  return true
}

const toJpeg = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', EVIDENCE_QUALITY))

interface LoopArgs {
  readonly videoRef: React.RefObject<HTMLVideoElement | null>
  readonly detector: PotholeDetector<HTMLCanvasElement> | null
  readonly tracker: GeoTracker
  readonly tripId: string | null
  readonly active: boolean
  /** Recent frames, so a later strike can claim the photo taken before it. */
  readonly frames: FrameBuffer
  /** Stamped whenever the camera sees a defect, for cross-sensor confirmation. */
  readonly lastVisionAt: React.RefObject<number | null>
}

/**
 * Samples the camera, runs the model and files what it finds.
 *
 * Sampling runs far below video rate on purpose: a vehicle at 40 km/h covers
 * about 11 m per second, so four frames a second sees every pothole at least
 * twice while leaving the WebView responsive.
 */
export const useDetectionLoop = ({
  videoRef,
  detector,
  tracker,
  tripId,
  active,
  frames,
  lastVisionAt,
}: LoopArgs) => {
  const canvasRef = useRef<HTMLCanvasElement>(document.createElement('canvas'))
  const sightingsRef = useRef(new RecentSightings())
  const busyRef = useRef(false)
  const [found, setFound] = useState<readonly Observation[]>([])
  const [live, setLive] = useState<readonly RawDetection[]>([])
  const [skippedNoFix, setSkippedNoFix] = useState(0)

  const sample = useCallback(async () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (busyRef.current || !video || !detector || !tripId) return
    if (!grabFrame(video, canvas)) return

    busyRef.current = true
    try {
      // Every sampled frame joins the ring buffer, whether or not the model
      // sees anything: a strike a second from now may want this exact frame.
      const snapshot = await toJpeg(canvas)
      if (snapshot) frames.push(snapshot, performance.now())

      const detections = await detector.detect({
        source: canvas,
        width: canvas.width,
        height: canvas.height,
      })
      setLive(detections)
      if (detections.length === 0) return
      lastVisionAt.current = performance.now()

      const fix = tracker.latest
      if (!fix || fix.accuracyM > MIN_USABLE_ACCURACY_M) {
        setSkippedNoFix((count) => count + detections.length)
        return
      }

      for (const detection of detections) {
        if (sightingsRef.current.isRepeat(detection.label, fix.point)) continue
        sightingsRef.current.record(detection.label, fix.point)

        const observation: Observation = {
          id: newId(),
          point: fix.point,
          gpsAccuracyM: fix.accuracyM,
          capturedAt: new Date().toISOString(),
          speedKmh: fix.speedKmh,
          severity: scoreSeverity(detection.bbox, detection.confidence),
          detection,
          jolt: null,
          source: 'vision',
          imageRef: null,
        }

        await enqueueObservation(observation, { tripId, modelId: detector.modelId }, await toJpeg(canvas))
        setFound((current) => [observation, ...current])
      }
    } finally {
      busyRef.current = false
    }
  }, [detector, frames, lastVisionAt, tracker, tripId, videoRef])

  useEffect(() => {
    if (!active) return
    const interval = setInterval(() => void sample(), 1000 / DEFAULT_DETECTOR_OPTIONS.sampleFps)
    return () => clearInterval(interval)
  }, [active, sample])

  useEffect(() => {
    if (!active) sightingsRef.current.clear()
  }, [active])

  return { found, live, skippedNoFix }
}
