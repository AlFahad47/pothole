import { describe, expect, test } from 'vitest'
import { decodeYoloOutput } from '../src/lib/detector/decode'
import type { DamageLabel } from '@gorto/core'

const LABELS: readonly DamageLabel[] = ['pothole', 'crack', 'alligator_crack']
const INPUT = 320
const CHANNELS = 4 + LABELS.length

/**
 * Build a YOLO output tensor holding one confident pothole.
 *
 * Ultralytics exports the detection head in either layout depending on version
 * and opset, so both are exercised here: a mismatch would not crash, it would
 * silently decode garbage boxes, which is far worse.
 */
const buildOutput = (anchors: number, layout: 'channels-first' | 'anchors-first') => {
  const data = new Float32Array(CHANNELS * anchors)
  const hit = 5

  // Centre 160,160 with a 64x48 box, in input-pixel units.
  const values = [160, 160, 64, 48, 0.91, 0.02, 0.01]

  values.forEach((value, channel) => {
    const index =
      layout === 'channels-first' ? channel * anchors + hit : hit * CHANNELS + channel
    data[index] = value
  })

  return { data, shape: layout === 'channels-first' ? [1, CHANNELS, anchors] : [1, anchors, CHANNELS], inputSize: INPUT }
}

describe('decodeYoloOutput', () => {
  test('decodes the channels-first layout', () => {
    const found = decodeYoloOutput(buildOutput(2100, 'channels-first'), 0.3, LABELS)

    expect(found).toHaveLength(1)
    expect(found[0]?.label).toBe('pothole')
    expect(found[0]?.confidence).toBeCloseTo(0.91, 2)
  })

  test('decodes the transposed anchors-first layout identically', () => {
    const found = decodeYoloOutput(buildOutput(2100, 'anchors-first'), 0.3, LABELS)

    expect(found).toHaveLength(1)
    expect(found[0]?.label).toBe('pothole')
    expect(found[0]?.confidence).toBeCloseTo(0.91, 2)
  })

  test('produces the same box from either layout', () => {
    const [first] = decodeYoloOutput(buildOutput(2100, 'channels-first'), 0.3, LABELS)
    const [second] = decodeYoloOutput(buildOutput(2100, 'anchors-first'), 0.3, LABELS)

    expect(first?.bbox.x).toBeCloseTo(second?.bbox.x ?? -1, 6)
    expect(first?.bbox.width).toBeCloseTo(second?.bbox.width ?? -1, 6)
  })

  test('converts centre-form pixels into normalised corner form', () => {
    const [box] = decodeYoloOutput(buildOutput(2100, 'channels-first'), 0.3, LABELS)

    // centre 160 with width 64 -> left edge 128, normalised 128/320 = 0.4
    expect(box?.bbox.x).toBeCloseTo(0.4, 4)
    expect(box?.bbox.width).toBeCloseTo(64 / INPUT, 4)
    expect(box?.bbox.height).toBeCloseTo(48 / INPUT, 4)
  })

  test('drops detections below the confidence floor', () => {
    expect(decodeYoloOutput(buildOutput(2100, 'channels-first'), 0.95, LABELS)).toHaveLength(0)
  })

  test('picks the highest scoring class', () => {
    const output = buildOutput(2100, 'channels-first')
    // Make alligator_crack the winner instead of pothole.
    output.data[4 * 2100 + 5] = 0.10
    output.data[6 * 2100 + 5] = 0.88

    expect(decodeYoloOutput(output, 0.3, LABELS)[0]?.label).toBe('alligator_crack')
  })

  test('returns nothing for an all-zero tensor', () => {
    const empty = { data: new Float32Array(CHANNELS * 2100), shape: [1, CHANNELS, 2100], inputSize: INPUT }

    expect(decodeYoloOutput(empty, 0.3, LABELS)).toHaveLength(0)
  })

  test('handles a COCO-sized head without mistaking classes for anchors', () => {
    // 84 channels is still far below the anchor count, so the layout probe
    // must not be fooled by a model with many classes.
    const channels = 84
    const anchors = 2100
    const data = new Float32Array(channels * anchors)
    data[0 * anchors + 3] = 100
    data[1 * anchors + 3] = 100
    data[2 * anchors + 3] = 40
    data[3 * anchors + 3] = 40
    data[4 * anchors + 3] = 0.8

    const found = decodeYoloOutput({ data, shape: [1, channels, anchors], inputSize: INPUT }, 0.3, LABELS)

    expect(found).toHaveLength(1)
  })
})
