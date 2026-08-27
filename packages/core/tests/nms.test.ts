import { describe, expect, test } from 'vitest'
import { intersectionOverUnion, nonMaxSuppression } from '../src/detection/nms'
import type { RawDetection } from '../src/types'

const detection = (
  x: number,
  y: number,
  size: number,
  confidence: number,
  label: RawDetection['label'] = 'pothole',
): RawDetection => ({
  label,
  confidence,
  bbox: { x, y, width: size, height: size },
})

describe('intersectionOverUnion', () => {
  test('returns 1 for identical boxes', () => {
    const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }

    expect(intersectionOverUnion(box, box)).toBeCloseTo(1)
  })

  test('returns 0 for boxes that do not touch', () => {
    const left = { x: 0, y: 0, width: 0.1, height: 0.1 }
    const right = { x: 0.5, y: 0.5, width: 0.1, height: 0.1 }

    expect(intersectionOverUnion(left, right)).toBe(0)
  })

  test('returns one third for boxes overlapping on half their area', () => {
    // Two unit boxes offset by half: intersection 0.5, union 1.5.
    const a = { x: 0, y: 0, width: 1, height: 1 }
    const b = { x: 0.5, y: 0, width: 1, height: 1 }

    expect(intersectionOverUnion(a, b)).toBeCloseTo(1 / 3)
  })

  test('returns 0 when a box has no area', () => {
    const empty = { x: 0, y: 0, width: 0, height: 0 }
    const real = { x: 0, y: 0, width: 0.2, height: 0.2 }

    expect(intersectionOverUnion(empty, real)).toBe(0)
  })
})

describe('nonMaxSuppression', () => {
  test('returns an empty list when given nothing', () => {
    expect(nonMaxSuppression([], { iouThreshold: 0.45, minConfidence: 0.3 })).toEqual([])
  })

  test('drops detections below the confidence floor', () => {
    const kept = nonMaxSuppression([detection(0.1, 0.1, 0.2, 0.2)], {
      iouThreshold: 0.45,
      minConfidence: 0.3,
    })

    expect(kept).toEqual([])
  })

  test('keeps only the strongest of several boxes on the same pothole', () => {
    const kept = nonMaxSuppression(
      [detection(0.1, 0.1, 0.2, 0.6), detection(0.11, 0.11, 0.2, 0.9), detection(0.12, 0.1, 0.2, 0.7)],
      { iouThreshold: 0.45, minConfidence: 0.3 },
    )

    expect(kept).toHaveLength(1)
    expect(kept[0]?.confidence).toBeCloseTo(0.9)
  })

  test('keeps boxes that overlap only slightly', () => {
    const kept = nonMaxSuppression([detection(0, 0, 0.2, 0.9), detection(0.18, 0, 0.2, 0.8)], {
      iouThreshold: 0.45,
      minConfidence: 0.3,
    })

    expect(kept).toHaveLength(2)
  })

  test('suppresses per class, so a crack over a pothole survives', () => {
    const kept = nonMaxSuppression(
      [detection(0.1, 0.1, 0.2, 0.9, 'pothole'), detection(0.1, 0.1, 0.2, 0.8, 'crack')],
      { iouThreshold: 0.45, minConfidence: 0.3 },
    )

    expect(kept).toHaveLength(2)
  })

  test('returns detections ordered strongest first', () => {
    const kept = nonMaxSuppression([detection(0, 0, 0.1, 0.5), detection(0.5, 0.5, 0.1, 0.95)], {
      iouThreshold: 0.45,
      minConfidence: 0.3,
    })

    expect(kept.map((d) => d.confidence)).toEqual([0.95, 0.5])
  })

  test('honours a cap on how many detections come back', () => {
    const many = Array.from({ length: 10 }, (_, i) => detection(i * 0.09, 0, 0.05, 0.9))

    const kept = nonMaxSuppression(many, {
      iouThreshold: 0.45,
      minConfidence: 0.3,
      maxDetections: 3,
    })

    expect(kept).toHaveLength(3)
  })

  test('does not mutate the input list', () => {
    const input = [detection(0, 0, 0.1, 0.5), detection(0.5, 0.5, 0.1, 0.95)]
    const snapshot = [...input]

    nonMaxSuppression(input, { iouThreshold: 0.45, minConfidence: 0.3 })

    expect(input).toEqual(snapshot)
  })
})
