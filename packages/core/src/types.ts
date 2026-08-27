/**
 * Shared domain vocabulary for Gorto.
 *
 * These types are consumed by the Capacitor app, the public web map and the
 * API client, so they stay free of any platform or DOM dependency.
 */

/** A WGS84 coordinate. */
export interface GeoPoint {
  readonly lat: number
  readonly lon: number
}

/** A detection box expressed as fractions (0..1) of the source frame. */
export interface BoundingBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * Road defect classes the vision model is trained to distinguish.
 *
 * These mirror what RDD2022 actually labels, which is what the detector is
 * trained on: potholes (D40), linear cracking (D00/D10 merged) and alligator
 * cracking (D20). The canonical list lives in services/ml/gorto_ml/classes.py
 * and ships beside the weights as classes.json.
 */
export type DamageLabel = 'pothole' | 'crack' | 'alligator_crack'

/** How badly a defect is likely to damage a vehicle or injure a rider. */
export type Severity = 'minor' | 'moderate' | 'severe' | 'critical'

/** A three-axis accelerometer reading, in m/s2, including gravity. */
export interface AccelSample {
  readonly x: number
  readonly y: number
  readonly z: number
  /** Milliseconds, monotonic within a session. */
  readonly at: number
}

export interface Vector3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

/**
 * A pothole strike felt through the vehicle rather than seen.
 *
 * This is the stronger kind of evidence: the camera reports a shape that might
 * be a pothole, while a jolt reports a hole the vehicle actually fell into.
 */
export interface JoltEvent {
  /** Largest vertical swing in the window, m/s2. The raw physical jolt. */
  readonly peakToPeak: number
  /** Jolt normalised for speed, so the score describes the hole not the ride. */
  readonly roughness: number
  readonly severity: Severity
  readonly speedKmh: number
  readonly at: number
}

/** Ordered worst-last, so a plain index comparison ranks severities. */
export const SEVERITY_ORDER: readonly Severity[] = ['minor', 'moderate', 'severe', 'critical']

/** One model hit on one frame, before any position is attached. */
export interface RawDetection {
  readonly label: DamageLabel
  readonly confidence: number
  readonly bbox: BoundingBox
}

/**
 * How a pothole was noticed.
 *
 * Worth recording per observation: a strike felt through the suspension is
 * stronger evidence than a shape spotted at distance, and an authority is
 * entitled to know which it is looking at.
 */
export type DetectionSource = 'vision' | 'motion' | 'fused'

/** A detection fused with the device position and motion at capture time. */
export interface Observation {
  readonly id: string
  readonly point: GeoPoint
  /** Reported GPS horizontal accuracy in metres; drives the merge radius. */
  readonly gpsAccuracyM: number
  readonly capturedAt: string
  readonly speedKmh: number | null
  readonly severity: Severity
  /** Present when the camera saw it; absent for a sensor-only strike. */
  readonly detection: RawDetection | null
  /** Present when the accelerometer felt it. */
  readonly jolt: JoltEvent | null
  readonly source: DetectionSource
  /** Local or remote key for the captured still, if one was kept. */
  readonly imageRef: string | null
}

/** Repeated sightings of one physical pothole, merged into a single record. */
export interface ObservationCluster {
  readonly id: string
  readonly point: GeoPoint
  readonly severity: Severity
  readonly confidence: number
  readonly observationCount: number
  readonly observationIds: readonly string[]
  readonly firstSeenAt: string
  readonly lastSeenAt: string
}

/**
 * Road classes as used by Bangladesh's road-owning agencies.
 *
 * RHD owns national, regional and zilla roads. LGED owns upazila, union and
 * village roads. Everything else is a local-body street.
 */
export type RoadClass =
  | 'national'
  | 'regional'
  | 'zilla'
  | 'upazila'
  | 'union'
  | 'village_a'
  | 'village_b'
  | 'city_street'
  | 'unclassified'

/** The nearest road segment found in the road index for a given point. */
export interface RoadSegmentMatch {
  readonly segmentId: string
  readonly roadName: string | null
  readonly roadCode: string | null
  readonly roadClass: RoadClass
  readonly distanceM: number
}

/** Administrative context resolved from boundary polygons. */
export interface AdminArea {
  readonly divisionName: string | null
  readonly districtName: string | null
  readonly upazilaName: string | null
  readonly cityCorporation: string | null
  readonly pourashava: string | null
}

/** Which body is answerable for a stretch of road. */
export type AuthorityKind =
  | 'RHD'
  | 'LGED'
  | 'CITY_CORPORATION'
  | 'POURASHAVA'
  | 'UNKNOWN'

/** The outcome of routing a pothole to the body that must fix it. */
export interface AuthorityAssignment {
  readonly authority: AuthorityKind
  readonly authorityName: string | null
  readonly roadName: string | null
  readonly roadCode: string | null
  readonly roadClass: RoadClass | null
  /** 0..1 confidence that this really is the responsible body. */
  readonly confidence: number
  /** Plain-language justification, shown to the citizen and to the agency. */
  readonly reason: string
}
