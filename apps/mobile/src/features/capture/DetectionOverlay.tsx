import type { RawDetection, Severity } from '@gorto/core'
import { scoreSeverity } from '@gorto/core'

const SEVERITY_COLOUR: Record<Severity, string> = {
  minor: 'var(--minor)',
  moderate: 'var(--moderate)',
  severe: 'var(--severe)',
  critical: 'var(--critical)',
}

const asPercent = (fraction: number): string => `${(fraction * 100).toFixed(2)}%`

interface Props {
  readonly detections: readonly RawDetection[]
}

/** Draws the current frame's boxes over the viewfinder. */
export const DetectionOverlay = ({ detections }: Props) => (
  <div className="viewfinder__overlay">
    {detections.map((detection, index) => {
      const colour = SEVERITY_COLOUR[scoreSeverity(detection.bbox, detection.confidence)]

      return (
        <div
          key={`${detection.label}-${index}`}
          className="box"
          style={{
            borderColor: colour,
            left: asPercent(detection.bbox.x),
            top: asPercent(detection.bbox.y),
            width: asPercent(detection.bbox.width),
            height: asPercent(detection.bbox.height),
          }}
        >
          <span className="box__label" style={{ background: colour }}>
            {detection.label} {Math.round(detection.confidence * 100)}%
          </span>
        </div>
      )
    })}
  </div>
)
