import type { BoundingBox, RawDetection } from '../types'

export interface SuppressionOptions {
  /** Boxes of one class overlapping more than this are treated as duplicates. */
  readonly iouThreshold: number
  /** Detections scoring below this never leave the detector. */
  readonly minConfidence: number
  /** Optional ceiling on returned boxes, strongest kept first. */
  readonly maxDetections?: number
}

const areaOf = (box: BoundingBox): number => Math.max(0, box.width) * Math.max(0, box.height)

const overlapArea = (a: BoundingBox, b: BoundingBox): number => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)

  return width <= 0 || height <= 0 ? 0 : width * height
}

/** Overlap of two boxes as a fraction of the area they jointly cover. */
export const intersectionOverUnion = (a: BoundingBox, b: BoundingBox): number => {
  const intersection = overlapArea(a, b)
  const union = areaOf(a) + areaOf(b) - intersection

  return union <= 0 ? 0 : intersection / union
}

/**
 * Collapse a model's raw boxes down to one per real defect.
 *
 * A detector fires several overlapping boxes on the same pothole; this keeps
 * the strongest and drops the rest. Suppression is per class, so a crack
 * detected across the same patch of road as a pothole is not swallowed by it.
 *
 * The input list is left untouched.
 */
export const nonMaxSuppression = (
  detections: readonly RawDetection[],
  options: SuppressionOptions,
): readonly RawDetection[] => {
  const ranked = detections
    .filter((d) => d.confidence >= options.minConfidence)
    .slice()
    .sort((a, b) => b.confidence - a.confidence)

  const kept: RawDetection[] = []

  for (const candidate of ranked) {
    if (options.maxDetections !== undefined && kept.length >= options.maxDetections) break

    const isDuplicate = kept.some(
      (chosen) =>
        chosen.label === candidate.label &&
        intersectionOverUnion(chosen.bbox, candidate.bbox) > options.iouThreshold,
    )

    if (!isDuplicate) kept.push(candidate)
  }

  return kept
}
