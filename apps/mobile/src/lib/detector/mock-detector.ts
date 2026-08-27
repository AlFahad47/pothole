import type { DetectorFrame, PotholeDetector, RawDetection } from '@gorto/core'

/** How often the fake detector claims to see something, per frame. */
const HIT_RATE = 0.08

/**
 * Stand-in detector for development before trained weights exist.
 *
 * It lets the whole pipeline — capture, GPS fusion, clustering, offline queue,
 * sync — be exercised end to end on a laptop with no model file present.
 */
export class MockPotholeDetector implements PotholeDetector<HTMLCanvasElement> {
  readonly modelId = 'mock-detector'

  async load(): Promise<void> {
    // Nothing to load.
  }

  async detect(_frame: DetectorFrame<HTMLCanvasElement>): Promise<readonly RawDetection[]> {
    if (Math.random() > HIT_RATE) return []

    const size = 0.08 + Math.random() * 0.22

    return [
      {
        label: 'pothole',
        confidence: 0.55 + Math.random() * 0.4,
        // Potholes appear in the lower half of a road-facing frame.
        bbox: {
          x: Math.random() * (1 - size),
          y: 0.5 + Math.random() * (0.5 - size),
          width: size,
          height: size * 0.7,
        },
      },
    ]
  }

  async dispose(): Promise<void> {
    // Nothing to release.
  }
}
