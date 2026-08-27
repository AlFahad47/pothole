import { describe, expect, test } from 'vitest'
import { scoreSeverity } from '../src/detection/severity'
import type { BoundingBox } from '../src/types'

const boxCovering = (areaRatio: number): BoundingBox => {
  const side = Math.sqrt(areaRatio)
  return { x: 0.5 - side / 2, y: 0.6, width: side, height: side }
}

describe('scoreSeverity', () => {
  test('rates a tiny blemish as minor', () => {
    expect(scoreSeverity(boxCovering(0.002), 0.9)).toBe('minor')
  })

  test('rates a mid-sized hole as moderate', () => {
    expect(scoreSeverity(boxCovering(0.02), 0.9)).toBe('moderate')
  })

  test('rates a large hole as severe', () => {
    expect(scoreSeverity(boxCovering(0.05), 0.9)).toBe('severe')
  })

  test('rates a hole spanning much of the frame as critical', () => {
    expect(scoreSeverity(boxCovering(0.2), 0.9)).toBe('critical')
  })

  test('caps severity at moderate when the model is unsure', () => {
    // A shadow or a manhole cover can look large but scores low confidence.
    expect(scoreSeverity(boxCovering(0.2), 0.4)).toBe('moderate')
  })

  test('does not cap severity once confidence clears the threshold', () => {
    expect(scoreSeverity(boxCovering(0.2), 0.6)).toBe('critical')
  })

  test('treats a zero-area box as minor rather than throwing', () => {
    expect(scoreSeverity({ x: 0.5, y: 0.5, width: 0, height: 0 }, 0.9)).toBe('minor')
  })
})
