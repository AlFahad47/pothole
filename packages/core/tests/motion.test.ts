import { describe, expect, test } from 'vitest'
import { JoltDetector } from '../src/motion/jolt-detector'
import { GravityEstimator, verticalComponent } from '../src/motion/gravity'
import type { AccelSample } from '../src/types'

const G = 9.81

/** Feed a run of samples, returning every jolt the detector emitted. */
const feed = (
  detector: JoltDetector,
  samples: readonly AccelSample[],
  speedKmh: number | null,
) => samples.map((s) => detector.push(s, speedKmh)).filter((e) => e !== null)

/** Steady driving: gravity on Z plus small road noise. */
const cruising = (count: number, startAt = 0, noise = 0.25): AccelSample[] =>
  Array.from({ length: count }, (_, i) => ({
    x: Math.sin(i) * noise,
    y: Math.cos(i) * noise,
    z: G + Math.sin(i * 0.7) * noise,
    at: startAt + i * 16,
  }))

/** The drop-then-slam signature of a wheel entering and leaving a pothole. */
const potholeHit = (startAt: number, depth: number): AccelSample[] => [
  { x: 0, y: 0, z: G - depth, at: startAt },
  { x: 0, y: 0, z: G - depth * 0.8, at: startAt + 16 },
  { x: 0, y: 0, z: G + depth * 1.2, at: startAt + 32 },
  { x: 0, y: 0, z: G + depth * 0.6, at: startAt + 48 },
  { x: 0, y: 0, z: G, at: startAt + 64 },
]

describe('GravityEstimator', () => {
  test('converges on the gravity vector from steady samples', () => {
    const estimator = new GravityEstimator()
    cruising(200).forEach((s) => estimator.update(s))

    const gravity = estimator.vector
    expect(gravity).not.toBeNull()
    expect(gravity!.z).toBeCloseTo(G, 0)
    expect(Math.abs(gravity!.x)).toBeLessThan(1)
  })

  test('finds gravity on whichever axis the phone is oriented along', () => {
    // Phone lying on its side: gravity reads on X, not Z.
    const estimator = new GravityEstimator()
    for (let i = 0; i < 200; i += 1) {
      estimator.update({ x: G, y: 0.1, z: 0.1, at: i * 16 })
    }

    expect(estimator.vector!.x).toBeCloseTo(G, 0)
  })
})

describe('verticalComponent', () => {
  test('projects motion along gravity, whatever the axis', () => {
    const along = verticalComponent({ x: 0, y: 0, z: 3 }, { x: 0, y: 0, z: G })
    expect(along).toBeCloseTo(3, 3)
  })

  test('reports zero for motion perpendicular to gravity', () => {
    // Braking is horizontal; it must not register as a vertical jolt.
    const across = verticalComponent({ x: 5, y: 0, z: 0 }, { x: 0, y: 0, z: G })
    expect(Math.abs(across)).toBeLessThan(1e-6)
  })
})

describe('JoltDetector', () => {
  test('stays silent through steady cruising', () => {
    expect(feed(new JoltDetector(), cruising(200), 35)).toEqual([])
  })

  test('fires on a sharp pothole hit', () => {
    const detector = new JoltDetector()
    feed(detector, cruising(150), 35)

    const events = feed(detector, potholeHit(150 * 16, 7), 35)

    expect(events).toHaveLength(1)
    expect(events[0]!.peakToPeak).toBeGreaterThan(6)
  })

  test('ignores jolts while stopped or crawling', () => {
    // A phone handled at a traffic light must not invent potholes.
    const detector = new JoltDetector()
    feed(detector, cruising(150), 0)

    expect(feed(detector, potholeHit(150 * 16, 9), 2)).toEqual([])
  })

  test('ignores jolts when speed is unknown', () => {
    const detector = new JoltDetector()
    feed(detector, cruising(150), null)

    expect(feed(detector, potholeHit(150 * 16, 9), null)).toEqual([])
  })

  test('does not report the same pothole twice in quick succession', () => {
    const detector = new JoltDetector()
    feed(detector, cruising(150), 35)

    const first = feed(detector, potholeHit(150 * 16, 8), 35)
    // The rear wheel hits the same hole a moment later.
    const second = feed(detector, potholeHit(150 * 16 + 200, 8), 35)

    expect(first).toHaveLength(1)
    expect(second).toHaveLength(0)
  })

  test('reports a separate pothole once the refractory period passes', () => {
    const detector = new JoltDetector()
    feed(detector, cruising(150), 35)
    feed(detector, potholeHit(150 * 16, 8), 35)
    feed(detector, cruising(80, 150 * 16 + 100), 35)

    expect(feed(detector, potholeHit(150 * 16 + 2400, 8), 35)).toHaveLength(1)
  })

  test('rejects braking, which is horizontal rather than vertical', () => {
    const detector = new JoltDetector()
    feed(detector, cruising(150), 35)

    // Hard deceleration along X, gravity still on Z.
    const braking: AccelSample[] = Array.from({ length: 10 }, (_, i) => ({
      x: -8,
      y: 0,
      z: G,
      at: 150 * 16 + i * 16,
    }))

    expect(feed(detector, braking, 35)).toEqual([])
  })

  test('detects a hit the same way when the phone is mounted sideways', () => {
    // Gravity on X: the projection must find the jolt regardless.
    const detector = new JoltDetector()
    for (let i = 0; i < 150; i += 1) {
      detector.push({ x: G, y: 0.2, z: 0.2, at: i * 16 }, 35)
    }

    const sideways: AccelSample[] = [
      { x: G - 7, y: 0, z: 0, at: 150 * 16 },
      { x: G - 5, y: 0, z: 0, at: 150 * 16 + 16 },
      { x: G + 8, y: 0, z: 0, at: 150 * 16 + 32 },
      { x: G, y: 0, z: 0, at: 150 * 16 + 48 },
    ]

    expect(feed(detector, sideways, 35)).toHaveLength(1)
  })

  test('rates the same jolt as less severe at higher speed', () => {
    // A given hole hit faster produces a bigger jolt; severity is about the
    // hole, not the speed, so the score must be normalised.
    const slow = new JoltDetector()
    feed(slow, cruising(150), 15)
    const slowEvent = feed(slow, potholeHit(150 * 16, 8), 15)[0]!

    const fast = new JoltDetector()
    feed(fast, cruising(150), 60)
    const fastEvent = feed(fast, potholeHit(150 * 16, 8), 60)[0]!

    expect(fastEvent.roughness).toBeLessThan(slowEvent.roughness)
  })

  test('escalates severity with the size of the jolt', () => {
    const mild = new JoltDetector()
    feed(mild, cruising(150), 35)
    const mildEvent = feed(mild, potholeHit(150 * 16, 6), 35)[0]!

    const brutal = new JoltDetector()
    feed(brutal, cruising(150), 35)
    const brutalEvent = feed(brutal, potholeHit(150 * 16, 20), 35)[0]!

    const order = ['minor', 'moderate', 'severe', 'critical']
    expect(order.indexOf(brutalEvent.severity)).toBeGreaterThan(
      order.indexOf(mildEvent.severity),
    )
  })

  test('needs a settled gravity estimate before reporting anything', () => {
    // The very first samples must not be read as a jolt.
    const detector = new JoltDetector()

    expect(feed(detector, potholeHit(0, 9), 35)).toEqual([])
  })
})
