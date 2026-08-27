import type { DamageLabel, RawDetection } from '@gorto/core'

/**
 * Fallback class order, used only if the model ships without `classes.json`.
 *
 * The real list is written next to the weights at export time and read at
 * load, because the model emits a score per class *index*: if this order and
 * the trained weights disagree, every detection is silently mislabelled.
 */
export const MODEL_LABELS: readonly DamageLabel[] = ['pothole', 'crack', 'alligator_crack']

export interface YoloOutput {
  /** Flat tensor data from the detection head. */
  readonly data: Float32Array
  /** Tensor shape as reported by the model, e.g. `[1, 7, 2100]`. */
  readonly shape: readonly number[]
  /** Square edge length the frame was resized to before inference. */
  readonly inputSize: number
}

const BOX_CHANNELS = 4

/**
 * Largest plausible channel count for a detection head.
 *
 * Channels are `4 + numClasses`; even a COCO model has only 84. Anchor counts
 * start in the thousands (2100 at 320px, 8400 at 640px), so the two can be
 * told apart by size without trusting the axis order.
 */
const MAX_CHANNELS = 512

interface Layout {
  readonly channels: number
  readonly anchors: number
  readonly channelsFirst: boolean
}

/**
 * Work out which axis holds channels and which holds anchors.
 *
 * Ultralytics emits `[1, channels, anchors]` or the transposed
 * `[1, anchors, channels]` depending on version and export path. Guessing
 * wrong does not throw — it silently decodes nonsense boxes — so the axis is
 * identified by magnitude rather than assumed.
 */
const resolveLayout = (shape: readonly number[]): Layout | null => {
  const [, first = 0, second = 0] = shape
  if (first <= 0 || second <= 0) return null

  const channelsFirst = first <= second
  const channels = channelsFirst ? first : second
  const anchors = channelsFirst ? second : first

  if (channels <= BOX_CHANNELS || channels > MAX_CHANNELS) return null

  return { channels, anchors, channelsFirst }
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/**
 * Turn a YOLO detection head into detections in normalised frame space.
 *
 * The model emits centre-form boxes in input-pixel units; the rest of the app
 * works in 0..1 fractions of the frame, so the conversion happens once here.
 *
 * Boxes are returned unsuppressed — run them through `nonMaxSuppression` next.
 */
export const decodeYoloOutput = (
  output: YoloOutput,
  minConfidence: number,
  labels: readonly DamageLabel[] = MODEL_LABELS,
): readonly RawDetection[] => {
  const layout = resolveLayout(output.shape)
  if (!layout) return []

  const { data, inputSize } = output
  const { channels, anchors, channelsFirst } = layout
  const classCount = channels - BOX_CHANNELS
  const detections: RawDetection[] = []

  const at = (channel: number, anchor: number): number =>
    (channelsFirst ? data[channel * anchors + anchor] : data[anchor * channels + channel]) ?? 0

  for (let anchor = 0; anchor < anchors; anchor += 1) {
    let bestScore = 0
    let bestClass = -1

    for (let classIndex = 0; classIndex < classCount; classIndex += 1) {
      const score = at(BOX_CHANNELS + classIndex, anchor)
      if (score > bestScore) {
        bestScore = score
        bestClass = classIndex
      }
    }

    if (bestClass < 0 || bestScore < minConfidence) continue

    const centreX = at(0, anchor) / inputSize
    const centreY = at(1, anchor) / inputSize
    const width = at(2, anchor) / inputSize
    const height = at(3, anchor) / inputSize

    detections.push({
      label: labels[bestClass] ?? 'pothole',
      confidence: bestScore,
      bbox: {
        x: clamp01(centreX - width / 2),
        y: clamp01(centreY - height / 2),
        width: clamp01(width),
        height: clamp01(height),
      },
    })
  }

  return detections
}
