import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { MODEL_LABELS } from '../src/lib/detector/decode'

/**
 * Guards against shipping the wrong weights.
 *
 * This exists because it already happened: a COCO object-detection model was
 * staged into the app to prove the ONNX runtime worked, and shipped to a real
 * phone. The app then dutifully detected people, keyboards and bottles instead
 * of potholes, and nothing in the build objected.
 *
 * The checks run only when a model is actually bundled, so a fresh checkout
 * with no weights still passes.
 */

const MODEL_DIR = join(__dirname, '..', 'public', 'models', 'gorto-bd-v1')
const MODEL_PATH = join(MODEL_DIR, 'model.onnx')
const CLASSES_PATH = join(MODEL_DIR, 'classes.json')

const modelIsBundled = existsSync(MODEL_PATH)

describe.runIf(modelIsBundled)('bundled model', () => {
  const manifest = existsSync(CLASSES_PATH)
    ? (JSON.parse(readFileSync(CLASSES_PATH, 'utf-8')) as {
        classes?: unknown
        inputSize?: unknown
      })
    : null

  test('ships a classes.json beside the weights', () => {
    // Without it the app falls back to a compiled-in order that may not match
    // the weights, silently mislabelling every detection.
    expect(manifest).not.toBeNull()
  })

  test('declares exactly the classes this app understands', () => {
    expect(manifest?.classes).toEqual([...MODEL_LABELS])
  })

  test('does not ship a general-purpose object detector', () => {
    const classes = (manifest?.classes ?? []) as string[]
    const givenAway = ['person', 'bottle', 'keyboard', 'mouse', 'car', 'chair']

    expect(classes.filter((name) => givenAway.includes(name))).toEqual([])
  })

  test('matches the input size the detector runs at', () => {
    expect(manifest?.inputSize).toBe(320)
  })

  test('is a plausible model file rather than an HTML error page', () => {
    expect(statSync(MODEL_PATH).size).toBeGreaterThan(1_000_000)
  })
})
