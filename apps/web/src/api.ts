import type { Severity } from '@gorto/core'

export interface Contract {
  readonly tender_id: string | null
  readonly package_no: string | null
  readonly title: string
  readonly contractor_name: string | null
  readonly procuring_entity: string | null
  readonly contract_value_bdt: number | null
  readonly awarded_on: string | null
  readonly completion_due_on: string | null
  readonly defect_liability_until: string | null
  readonly under_defect_liability: boolean
  readonly source_url: string | null
  readonly match_confidence: number
}

export interface Pothole {
  readonly id: string
  readonly lat: number
  readonly lon: number
  readonly severity: Severity
  readonly confidence: number
  readonly observation_count: number
  readonly device_count: number
  readonly first_seen_at: string
  readonly last_seen_at: string
  readonly status: string
  readonly authority: string
  readonly authority_name: string | null
  readonly authority_confidence: number
  readonly road_name: string | null
  readonly road_code: string | null
  readonly contract: Contract | null
}

export interface Bounds {
  readonly minLon: number
  readonly minLat: number
  readonly maxLon: number
  readonly maxLat: number
}

const query = (bounds: Bounds): string =>
  new URLSearchParams({
    min_lon: String(bounds.minLon),
    min_lat: String(bounds.minLat),
    max_lon: String(bounds.maxLon),
    max_lat: String(bounds.maxLat),
  }).toString()

export const fetchPotholes = async (bounds: Bounds): Promise<readonly Pothole[]> => {
  const response = await fetch(`/api/v1/potholes?${query(bounds)}`)
  if (!response.ok) throw new Error(`Map data unavailable (${response.status})`)
  return (await response.json()) as Pothole[]
}

export const fetchPothole = async (id: string): Promise<Pothole> => {
  const response = await fetch(`/api/v1/potholes/${id}`)
  if (!response.ok) throw new Error(`Pothole unavailable (${response.status})`)
  return (await response.json()) as Pothole
}
