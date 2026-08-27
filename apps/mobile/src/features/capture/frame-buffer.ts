/**
 * How far back to reach for the photo of a pothole you just hit.
 *
 * By the time the jolt is felt, the hole is under the vehicle and out of
 * frame. At 30 km/h a vehicle covers about 6 m in this window, which puts the
 * hole comfortably ahead in the chosen frame.
 */
export const LOOKBACK_MS = 700

/** Frames kept. At 4 fps this is roughly three seconds of history. */
export const CAPACITY = 12

/**
 * A frame older than this is useless as evidence — the hole is long gone or
 * the vehicle has moved on to a different stretch of road.
 */
export const MAX_FRAME_AGE_MS = 2500

export interface BufferedFrame {
  readonly blob: Blob
  readonly at: number
}

/**
 * Choose the frame that best shows a pothole struck at `joltAt`.
 *
 * Returns null rather than a poor match: a complaint with the wrong photo
 * attached is worse than a complaint with none.
 */
export const frameForJolt = (
  frames: readonly BufferedFrame[],
  joltAt: number,
  lookbackMs: number = LOOKBACK_MS,
): BufferedFrame | null => {
  const target = joltAt - lookbackMs

  let best: BufferedFrame | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const frame of frames) {
    // Frames captured after the strike cannot show the hole ahead.
    if (frame.at > joltAt) continue

    const distance = Math.abs(frame.at - target)
    if (distance < bestDistance) {
      bestDistance = distance
      best = frame
    }
  }

  if (best === null) return null

  return joltAt - best.at <= MAX_FRAME_AGE_MS ? best : null
}

/**
 * Fixed-size ring of recent camera frames.
 *
 * Held in memory only: these are candidates, and all but the one matching a
 * strike are discarded, so nothing hits storage unless it becomes evidence.
 */
export class FrameBuffer {
  #frames: BufferedFrame[] = []

  get size(): number {
    return this.#frames.length
  }

  push(blob: Blob, at: number): void {
    this.#frames = [...this.#frames, { blob, at }].slice(-CAPACITY)
  }

  /** The best photo of a pothole struck at `joltAt`, if one was captured. */
  forJolt(joltAt: number): BufferedFrame | null {
    return frameForJolt(this.#frames, joltAt)
  }

  clear(): void {
    this.#frames = []
  }
}
