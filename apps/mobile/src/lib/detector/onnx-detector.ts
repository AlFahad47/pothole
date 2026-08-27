import * as ort from 'onnxruntime-web/wasm'
import {
  nonMaxSuppression,
  type DamageLabel,
  type DetectorFrame,
  type DetectorOptions,
  type PotholeDetector,
  type RawDetection,
} from '@gorto/core'
import { MODEL_LABELS, decodeYoloOutput } from './decode'

/** Overlap above which two boxes of one class are the same defect. */
const IOU_THRESHOLD = 0.45

/** A single frame should never yield more than this; more means confusion. */
const MAX_DETECTIONS_PER_FRAME = 12

/**
 * Runs a YOLO model in the WebView via ONNX Runtime Web.
 *
 * ONNX replaced TensorFlow.js here for a concrete reason: Ultralytics removed
 * TFJS export in 8.4.83, redirecting it to LiteRT, which only builds on Linux
 * and macOS. ONNX exports cleanly on every platform and is a stable
 * interchange format, so the training machine no longer constrains the app.
 *
 * It stays behind `PotholeDetector`, so a native NNAPI/Core ML plugin can
 * still replace it later without the capture screen noticing.
 */
export class OnnxPotholeDetector implements PotholeDetector<HTMLCanvasElement> {
  readonly modelId: string

  #session: ort.InferenceSession | null = null
  #loading: Promise<void> | null = null
  #labels: readonly DamageLabel[] = MODEL_LABELS
  #inputName = 'images'
  /** Reused across frames so each inference does not allocate a new canvas. */
  #scratch: HTMLCanvasElement | null = null

  constructor(
    private readonly modelUrl: string,
    private readonly options: DetectorOptions,
    modelId = 'yolo11n-gorto-bd-v1-onnx',
  ) {
    this.modelId = modelId
  }

  async load(): Promise<void> {
    if (this.#session) return
    this.#loading ??= this.#loadOnce()
    await this.#loading
  }

  /**
   * Read the class list that shipped with these weights.
   *
   * The model emits a score per class index; this maps an index back to a
   * label. A mismatch would not fail loudly, it would mislabel every
   * detection, so an export without classes.json is worth warning about.
   */
  async #loadLabels(): Promise<void> {
    try {
      const response = await fetch(this.modelUrl.replace(/model\.onnx$/, 'classes.json'))
      if (response.ok) {
        const payload = (await response.json()) as { classes?: string[] }
        if (Array.isArray(payload.classes) && payload.classes.length > 0) {
          this.#labels = payload.classes as DamageLabel[]
          return
        }
      }
    } catch {
      // Fall through to the compiled-in order.
    }
    console.warn('classes.json missing beside the model; using the built-in class order.')
  }

  async #loadOnce(): Promise<void> {
    // No wasmPaths override: Vite emits the runtime as a hashed asset and
    // rewrites the reference, so hard-coding a path would ship a second copy.
    // Threads need SharedArrayBuffer, which requires cross-origin isolation
    // the Capacitor WebView does not provide. Single-threaded SIMD it is.
    ort.env.wasm.numThreads = 1
    ort.env.logLevel = 'error'

    await this.#loadLabels()

    this.#session = await ort.InferenceSession.create(this.modelUrl, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    })
    this.#inputName = this.#session.inputNames[0] ?? 'images'

    // Compile and warm the graph now, so the first real frame is not slow.
    const size = this.options.inputSize
    const warmup = new ort.Tensor('float32', new Float32Array(3 * size * size), [1, 3, size, size])
    await this.#session.run({ [this.#inputName]: warmup })
  }

  /**
   * Resize the frame and convert it to the NCHW float tensor YOLO expects.
   *
   * The canvas gives HWC RGBA bytes; the model wants planar CHW RGB scaled to
   * 0..1, so the channels are de-interleaved by hand.
   */
  #toTensor(frame: DetectorFrame<HTMLCanvasElement>): ort.Tensor {
    const size = this.options.inputSize

    this.#scratch ??= document.createElement('canvas')
    const scratch = this.#scratch
    scratch.width = size
    scratch.height = size

    const context = scratch.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('2D canvas context unavailable for preprocessing.')
    context.drawImage(frame.source, 0, 0, size, size)

    const { data } = context.getImageData(0, 0, size, size)
    const planar = new Float32Array(3 * size * size)
    const pixels = size * size

    for (let i = 0; i < pixels; i += 1) {
      const offset = i * 4
      planar[i] = (data[offset] ?? 0) / 255
      planar[pixels + i] = (data[offset + 1] ?? 0) / 255
      planar[pixels * 2 + i] = (data[offset + 2] ?? 0) / 255
    }

    return new ort.Tensor('float32', planar, [1, 3, size, size])
  }

  async detect(frame: DetectorFrame<HTMLCanvasElement>): Promise<readonly RawDetection[]> {
    const session = this.#session
    if (!session) throw new Error('OnnxPotholeDetector.detect called before load()')

    const results = await session.run({ [this.#inputName]: this.#toTensor(frame) })
    const output = results[session.outputNames[0] ?? 'output0']
    if (!output) return []

    const decoded = decodeYoloOutput(
      {
        data: output.data as Float32Array,
        shape: output.dims,
        inputSize: this.options.inputSize,
      },
      this.options.minConfidence,
      this.#labels,
    )

    return nonMaxSuppression(decoded, {
      iouThreshold: IOU_THRESHOLD,
      minConfidence: this.options.minConfidence,
      maxDetections: MAX_DETECTIONS_PER_FRAME,
    })
  }

  async dispose(): Promise<void> {
    await this.#session?.release()
    this.#session = null
    this.#loading = null
    this.#scratch = null
  }
}
