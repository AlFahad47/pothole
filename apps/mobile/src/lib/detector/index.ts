import { DEFAULT_DETECTOR_OPTIONS, type DetectorOptions, type PotholeDetector } from '@gorto/core'
import { MockPotholeDetector } from './mock-detector'

/** Where the exported ONNX model is served from inside the app bundle. */
const MODEL_URL = '/models/gorto-bd-v1/model.onnx'

/** ONNX files begin with a protobuf field header; HTML pages do not. */
const MIN_PLAUSIBLE_MODEL_BYTES = 100_000

/**
 * Check whether real weights are actually present.
 *
 * A 200 is not enough. A dev server with SPA fallback answers every unknown
 * path with index.html and a 200, so trusting `response.ok` makes the app
 * believe a model exists, hand the runtime an HTML page, and fail. Both the
 * content type and the size have to look like a model before we believe it.
 */
const modelIsBundled = async (): Promise<boolean> => {
  try {
    const response = await fetch(MODEL_URL, { method: 'HEAD' })
    if (!response.ok) return false

    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('text/html')) return false

    const length = Number(response.headers.get('content-length') ?? '0')
    return length >= MIN_PLAUSIBLE_MODEL_BYTES
  } catch {
    return false
  }
}

/**
 * Pick the best detector available at runtime.
 *
 * Falls back to the mock whenever real weights cannot be loaded, for any
 * reason. Capture working with simulated detections is a far better outcome
 * than a screen that never becomes usable — and the UI says plainly which one
 * is running.
 *
 * ONNX Runtime is imported dynamically so a handset with no bundled weights
 * never downloads or instantiates the WASM runtime.
 */
export const createDetector = async (
  options: DetectorOptions = DEFAULT_DETECTOR_OPTIONS,
): Promise<PotholeDetector<HTMLCanvasElement>> => {
  if (!(await modelIsBundled())) return new MockPotholeDetector()

  try {
    const { OnnxPotholeDetector } = await import('./onnx-detector')
    const detector = new OnnxPotholeDetector(MODEL_URL, options)
    await detector.load()
    return detector
  } catch (cause) {
    console.warn('Falling back to the mock detector: real weights failed to load.', cause)
    return new MockPotholeDetector()
  }
}

export { MockPotholeDetector }
