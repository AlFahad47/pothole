import { useEffect, useMemo, useRef, useState } from 'react'
import type { PotholeDetector } from '@gorto/core'
import { createDetector } from '../../lib/detector'
import { GeoTracker } from '../../lib/geo/tracker'
import { MotionSensor } from '../../lib/motion/motion-sensor'
import { finishTrip, startTrip } from '../../lib/db/queue'
import { DetectionOverlay } from './DetectionOverlay'
import { FrameBuffer } from './frame-buffer'
import { useCameraStream } from './useCameraStream'
import { useDetectionLoop } from './useDetectionLoop'
import { useJoltDetection } from './useJoltDetection'
import { useTripDistance } from './useTripDistance'

export const CaptureScreen = () => {
  const tracker = useMemo(() => new GeoTracker(), [])
  const sensor = useMemo(() => new MotionSensor(), [])
  const frames = useMemo(() => new FrameBuffer(), [])
  const lastVisionAt = useRef<number | null>(null)

  const detectorRef = useRef<PotholeDetector<HTMLCanvasElement> | null>(null)
  const [detector, setDetector] = useState<PotholeDetector<HTMLCanvasElement> | null>(null)
  const [tripId, setTripId] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [motionReady, setMotionReady] = useState(false)

  const { videoRef, state, error, start, stop } = useCameraStream()
  const distanceM = useTripDistance(tracker, tripId !== null)

  const running = tripId !== null
  const isDemo = detector?.modelId === 'mock-detector'

  const { found, live, skippedNoFix } = useDetectionLoop({
    videoRef,
    detector,
    tracker,
    tripId,
    active: running && state === 'ready',
    frames,
    lastVisionAt,
  })

  const { strikes, skippedNoFix: joltsWithoutFix } = useJoltDetection({
    sensor,
    tracker,
    frames,
    tripId,
    active: running && motionReady,
    lastVisionAt,
  })

  useEffect(() => {
    let cancelled = false

    void createDetector()
      .then((created) => {
        if (cancelled) return void created.dispose()
        detectorRef.current = created
        setDetector(created)
      })
      .catch((cause: unknown) => {
        setProblem(
          cause instanceof Error ? cause.message : 'The pothole detector failed to start.',
        )
      })

    return () => {
      cancelled = true
      void detectorRef.current?.dispose()
    }
  }, [])

  const beginTrip = async () => {
    setProblem(null)
    try {
      await tracker.start()
      await start()

      // The camera is optional; the accelerometer alone still finds potholes,
      // so a motion failure must not abort the trip.
      try {
        await sensor.start()
        setMotionReady(true)
      } catch (cause) {
        setMotionReady(false)
        setProblem(
          cause instanceof Error
            ? `${cause.message} Detection will rely on the camera alone.`
            : 'Motion sensing unavailable; using the camera alone.',
        )
      }

      const trip = await startTrip()
      setTripId(trip.id)
    } catch (cause) {
      setProblem(cause instanceof Error ? cause.message : 'Could not start the trip.')
    }
  }

  const endTrip = async () => {
    if (tripId) await finishTrip(tripId, distanceM)
    setTripId(null)
    setMotionReady(false)
    await tracker.stop()
    await sensor.stop()
    frames.clear()
    stop()
  }

  const total = found.length + strikes.length
  const missedFixes = skippedNoFix + joltsWithoutFix

  return (
    <>
      <div className={running && state === 'ready' ? 'viewfinder' : 'viewfinder viewfinder--idle'}>
        <video ref={videoRef} playsInline muted />
        {state !== 'ready' && (
          <div className="viewfinder__placeholder">
            <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.2-2h7l1.2 2h1.8A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            <p>
              ক্যামেরা বন্ধ — যাত্রা শুরু করলে চালু হবে।
              <br />
              Camera starts when you begin a trip.
            </p>
          </div>
        )}
        <DetectionOverlay detections={running ? live : []} />
        <div className="hud">
          <span className="hud__chip">
            {running ? `${total} গর্ত · ${(distanceM / 1000).toFixed(1)} km` : 'প্রস্তুত'}
          </span>
          <span className="hud__chip">
            {running && motionReady ? '📳 ' : ''}
            {detector ? (isDemo ? 'ডেমো · Demo' : 'AI সক্রিয়') : 'মডেল লোড হচ্ছে…'}
          </span>
        </div>
      </div>

      <div className="list">
        <button
          className={running ? 'button button--stop' : 'button'}
          onClick={() => void (running ? endTrip() : beginTrip())}
          disabled={!detector}
        >
          {running ? 'যাত্রা শেষ করুন · Stop trip' : 'যাত্রা শুরু করুন · Start trip'}
        </button>

        {isDemo && (
          <p className="notice notice--warn">
            <strong>ক্যামেরা ডেমো মোড</strong> — ক্যামেরা শনাক্তকরণ নকল, তবে ঝাঁকুনি শনাক্তকরণ আসল।
            <br />
            <strong>Camera in demo mode:</strong> visual detections are simulated, but jolt
            detection is real — potholes you actually hit are recorded properly.
          </p>
        )}

        {(problem ?? error) && <p className="notice">{problem ?? error}</p>}

        {missedFixes > 0 && (
          <p className="notice">
            {missedFixes}টি শনাক্ত বাদ পড়েছে — GPS সংকেত দুর্বল।
            <br />
            {missedFixes} detections skipped while the GPS fix was too weak to place them.
          </p>
        )}

        {strikes.map((jolt) => (
          <div key={jolt.at} className="card">
            <span className={`pill pill--${jolt.severity}`}>{jolt.severity}</span>{' '}
            <strong>ঝাঁকুনি · Hit</strong>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 4 }}>
              {jolt.peakToPeak.toFixed(1)} m/s² jolt at {Math.round(jolt.speedKmh)} km/h
            </div>
          </div>
        ))}

        {found.map((observation) => (
          <div key={observation.id} className="card">
            <span className={`pill pill--${observation.severity}`}>{observation.severity}</span>{' '}
            <strong>দেখা গেছে · Seen</strong>
            <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 4 }}>
              ±{Math.round(observation.gpsAccuracyM)} m ·{' '}
              {Math.round((observation.detection?.confidence ?? 0) * 100)}% confidence
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
