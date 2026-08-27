import { describe, expect, test } from 'vitest'
import { haversineMetres } from '../src/geo/haversine'
import { clusterObservations } from '../src/geo/cluster'
import type { Observation } from '../src/types'

const observationAt = (
  lat: number,
  lon: number,
  overrides: Partial<Observation> = {},
): Observation => ({
  id: `obs-${lat}-${lon}`,
  point: { lat, lon },
  gpsAccuracyM: 5,
  capturedAt: '2026-08-26T09:00:00.000Z',
  speedKmh: 30,
  severity: 'moderate',
  detection: {
    label: 'pothole',
    confidence: 0.8,
    bbox: { x: 0.4, y: 0.6, width: 0.1, height: 0.1 },
  },
  jolt: null,
  source: 'vision',
  imageRef: null,
  ...overrides,
})

describe('haversineMetres', () => {
  test('returns zero for identical coordinates', () => {
    const dhaka = { lat: 23.8103, lon: 90.4125 }

    expect(haversineMetres(dhaka, dhaka)).toBe(0)
  })

  test('measures one degree of latitude as roughly 111 km', () => {
    const distance = haversineMetres({ lat: 23.0, lon: 90.4 }, { lat: 24.0, lon: 90.4 })

    expect(distance).toBeGreaterThan(110_500)
    expect(distance).toBeLessThan(111_500)
  })

  test('measures a small offset in metres', () => {
    // 0.0001 degrees of latitude is about 11.1 m anywhere on earth.
    const distance = haversineMetres({ lat: 23.8103, lon: 90.4125 }, { lat: 23.8104, lon: 90.4125 })

    expect(distance).toBeGreaterThan(10)
    expect(distance).toBeLessThan(12)
  })
})

describe('clusterObservations', () => {
  test('returns an empty list when given no observations', () => {
    expect(clusterObservations([])).toEqual([])
  })

  test('collapses repeated frames of the same pothole into one cluster', () => {
    // A phone sampling at 4 fps sees the same pothole several times within a few metres.
    const observations = [
      observationAt(23.8103, 90.4125),
      observationAt(23.81031, 90.4125),
      observationAt(23.81032, 90.4125),
    ]

    const clusters = clusterObservations(observations)

    expect(clusters).toHaveLength(1)
    expect(clusters[0]?.observationCount).toBe(3)
  })

  test('keeps potholes further apart than the radius as separate clusters', () => {
    const observations = [
      observationAt(23.8103, 90.4125),
      observationAt(23.8203, 90.4125), // ~1.1 km away
    ]

    expect(clusterObservations(observations)).toHaveLength(2)
  })

  test('promotes the cluster to the worst severity seen across its observations', () => {
    const observations = [
      observationAt(23.8103, 90.4125, { severity: 'minor' }),
      observationAt(23.81031, 90.4125, { severity: 'severe' }),
      observationAt(23.81032, 90.4125, { severity: 'moderate' }),
    ]

    expect(clusterObservations(observations)[0]?.severity).toBe('severe')
  })

  test('reports the highest confidence observed in the cluster', () => {
    const observations = [
      observationAt(23.8103, 90.4125, {
        detection: { label: 'pothole', confidence: 0.55, bbox: { x: 0, y: 0, width: 0.1, height: 0.1 } },
      }),
      observationAt(23.81031, 90.4125, {
        detection: { label: 'pothole', confidence: 0.91, bbox: { x: 0, y: 0, width: 0.1, height: 0.1 } },
      }),
    ]

    expect(clusterObservations(observations)[0]?.confidence).toBeCloseTo(0.91)
  })

  test('widens the merge radius when GPS accuracy is poor', () => {
    // Two readings 18 m apart with 25 m GPS error are very likely the same pothole.
    const observations = [
      observationAt(23.8103, 90.4125, { gpsAccuracyM: 25 }),
      observationAt(23.81046, 90.4125, { gpsAccuracyM: 25 }),
    ]

    expect(clusterObservations(observations)).toHaveLength(1)
  })

  test('places the cluster centroid between its member observations', () => {
    const clusters = clusterObservations([
      observationAt(23.8103, 90.4125),
      observationAt(23.81032, 90.4125),
    ])

    expect(clusters[0]?.point.lat).toBeCloseTo(23.81031, 5)
  })
})
