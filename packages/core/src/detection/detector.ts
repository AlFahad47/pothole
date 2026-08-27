import type { RawDetection } from '../types'

/**
 * A frame handed to the model, kept generic so core stays platform-free.
 *
 * `TFrame` is a canvas in the WebView detector, and a native texture handle
 * once a TFLite/Core ML Capacitor plugin takes over.
 */
export interface DetectorFrame<TFrame> {
  readonly width: number
  readonly height: number
  readonly source: TFrame
}

/**
 * Swappable pothole detector.
 *
 * The app talks only to this interface, so the TensorFlow.js WebGL detector we
 * ship first can be replaced by a native TFLite/Core ML plugin without any
 * change above this line.
 */
export interface PotholeDetector<TFrame> {
  /** Stable identifier recorded alongside detections, for model provenance. */
  readonly modelId: string
  /** Fetch and warm up weights. Safe to call more than once. */
  load(): Promise<void>
  detect(frame: DetectorFrame<TFrame>): Promise<readonly RawDetection[]>
  dispose(): Promise<void>
}

/** Tunables the capture screen passes down to whichever detector is active. */
export interface DetectorOptions {
  /** Detections below this score are dropped before they reach the app. */
  readonly minConfidence: number
  /** Frames per second to sample. Vehicles need far less than video rate. */
  readonly sampleFps: number
  /** Longest edge the frame is resized to before inference. */
  readonly inputSize: number
}

/**
 * Defaults tuned for a mid-range Android phone on a Dhaka street.
 *
 * At 40 km/h a vehicle covers ~11 m/s, so 4 fps sees every pothole at least
 * twice while leaving the WebView enough headroom to stay responsive.
 */
export const DEFAULT_DETECTOR_OPTIONS: DetectorOptions = {
  minConfidence: 0.35,
  sampleFps: 4,
  inputSize: 320,
}
