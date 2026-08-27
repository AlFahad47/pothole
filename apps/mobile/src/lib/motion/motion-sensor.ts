import { Motion } from '@capacitor/motion'
import type { AccelSample } from '@gorto/core'

export type AccelListener = (sample: AccelSample) => void

/**
 * Accelerometer feed for pothole strike detection.
 *
 * Reads `accelerationIncludingGravity` rather than the OS-fused
 * `acceleration`: the detector needs the gravity vector itself to work out
 * which way is down, and the fused value is null on a good number of Android
 * handsets anyway.
 */
export class MotionSensor {
  #handle: { remove: () => Promise<void> } | null = null
  #listeners = new Set<AccelListener>()
  #samples = 0

  /** Samples received this session; useful for reporting sensor health. */
  get sampleCount(): number {
    return this.#samples
  }

  get running(): boolean {
    return this.#handle !== null
  }

  async start(): Promise<void> {
    if (this.#handle) return

    // iOS 13+ gates motion behind an explicit grant that must originate from a
    // user gesture. Android needs nothing, and the call simply will not exist.
    const gate = (
      globalThis as unknown as {
        DeviceMotionEvent?: { requestPermission?: () => Promise<string> }
      }
    ).DeviceMotionEvent

    if (typeof gate?.requestPermission === 'function') {
      const outcome = await gate.requestPermission()
      if (outcome !== 'granted') {
        throw new Error('Motion permission is needed to feel potholes as you ride.')
      }
    }

    this.#handle = await Motion.addListener('accel', (event) => {
      const reading = event.accelerationIncludingGravity
      if (!reading) return

      this.#samples += 1
      this.#listeners.forEach((listener) =>
        listener({
          x: reading.x ?? 0,
          y: reading.y ?? 0,
          z: reading.z ?? 0,
          at: performance.now(),
        }),
      )
    })
  }

  async stop(): Promise<void> {
    await this.#handle?.remove()
    this.#handle = null
    this.#samples = 0
  }

  subscribe(listener: AccelListener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}
