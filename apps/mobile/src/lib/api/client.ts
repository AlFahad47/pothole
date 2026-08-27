import { getDeviceId } from '../device/device-id'
import type { QueuedObservation } from '../db/schema'

const BASE_URL = import.meta.env['VITE_API_BASE_URL'] ?? 'http://localhost:8000'

/** Give up on a single request rather than holding the queue open forever. */
const REQUEST_TIMEOUT_MS = 30_000

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const request = async (path: string, init: RequestInit): Promise<Response> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(`${BASE_URL}${path}`, { ...init, signal: controller.signal })
    if (!response.ok) {
      throw new ApiError(`${init.method ?? 'GET'} ${path} failed`, response.status)
    }
    return response
  } finally {
    clearTimeout(timer)
  }
}

export interface UploadResult {
  readonly id: string
}

/**
 * Send one observation and its evidence photo.
 *
 * The client-generated id travels with the payload so a retry after a dropped
 * response cannot create a duplicate pothole on the server.
 */
export const uploadObservation = async (
  observation: QueuedObservation,
  image: Blob | null,
): Promise<UploadResult> => {
  const form = new FormData()
  form.append(
    'observation',
    JSON.stringify({
      client_id: observation.id,
      trip_id: observation.tripId,
      model_id: observation.modelId,
      lat: observation.point.lat,
      lon: observation.point.lon,
      gps_accuracy_m: observation.gpsAccuracyM,
      captured_at: observation.capturedAt,
      speed_kmh: observation.speedKmh,
      severity: observation.severity,
      // How it was noticed. A sensor-only strike has no box; a camera-only
      // sighting has no jolt. The server records which, because a felt hit is
      // stronger evidence than a distant shape.
      source: observation.source,
      label: observation.detection?.label ?? null,
      confidence: observation.detection?.confidence ?? null,
      bbox: observation.detection?.bbox ?? null,
      jolt_peak_to_peak: observation.jolt?.peakToPeak ?? null,
      jolt_roughness: observation.jolt?.roughness ?? null,
    }),
  )

  if (image) form.append('image', image, `${observation.id}.jpg`)

  // Identifies the handset so the server can count distinct devices before
  // publishing a pothole. Anonymous and hashed again server-side.
  const response = await request('/api/v1/observations', {
    method: 'POST',
    body: form,
    headers: { 'X-Device-Id': await getDeviceId() },
  })
  return (await response.json()) as UploadResult
}
