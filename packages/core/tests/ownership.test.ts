import { describe, expect, test } from 'vitest'
import { resolveAuthority } from '../src/ownership/resolve-authority'
import type { AdminArea, RoadSegmentMatch } from '../src/types'

const ruralArea: AdminArea = {
  divisionName: 'Dhaka',
  districtName: 'Gazipur',
  upazilaName: 'Kaliakair',
  cityCorporation: null,
  pourashava: null,
}

const dhakaNorthArea: AdminArea = {
  divisionName: 'Dhaka',
  districtName: 'Dhaka',
  upazilaName: null,
  cityCorporation: 'Dhaka North City Corporation',
  pourashava: null,
}

const pourashavaArea: AdminArea = {
  divisionName: 'Khulna',
  districtName: 'Jessore',
  upazilaName: 'Jhikargachha',
  cityCorporation: null,
  pourashava: 'Jhikargachha Pourashava',
}

const roadMatch = (overrides: Partial<RoadSegmentMatch> = {}): RoadSegmentMatch => ({
  segmentId: 'N5-042',
  roadName: 'Dhaka-Aricha Highway',
  roadCode: 'N5',
  roadClass: 'national',
  distanceM: 4,
  ...overrides,
})

describe('resolveAuthority', () => {
  test('assigns a national highway to RHD', () => {
    const assignment = resolveAuthority(roadMatch(), ruralArea)

    expect(assignment.authority).toBe('RHD')
    expect(assignment.authorityName).toBe('Roads and Highways Department')
  })

  test('keeps a national highway with RHD even inside a city corporation', () => {
    // A highway passing through Dhaka is still RHD's asset, not the city's.
    const assignment = resolveAuthority(roadMatch(), dhakaNorthArea)

    expect(assignment.authority).toBe('RHD')
  })

  test('assigns regional and zilla roads to RHD', () => {
    expect(resolveAuthority(roadMatch({ roadClass: 'regional' }), ruralArea).authority).toBe('RHD')
    expect(resolveAuthority(roadMatch({ roadClass: 'zilla' }), ruralArea).authority).toBe('RHD')
  })

  test('assigns an ordinary city street to the city corporation', () => {
    const assignment = resolveAuthority(roadMatch({ roadClass: 'unclassified' }), dhakaNorthArea)

    expect(assignment.authority).toBe('CITY_CORPORATION')
    expect(assignment.authorityName).toBe('Dhaka North City Corporation')
  })

  test('assigns a municipal street to the pourashava', () => {
    const assignment = resolveAuthority(roadMatch({ roadClass: 'unclassified' }), pourashavaArea)

    expect(assignment.authority).toBe('POURASHAVA')
    expect(assignment.authorityName).toBe('Jhikargachha Pourashava')
  })

  test('assigns a rural upazila road to LGED', () => {
    const assignment = resolveAuthority(roadMatch({ roadClass: 'upazila' }), ruralArea)

    expect(assignment.authority).toBe('LGED')
    expect(assignment.authorityName).toBe('Local Government Engineering Department')
  })

  test('assigns village roads to LGED', () => {
    expect(resolveAuthority(roadMatch({ roadClass: 'village_a' }), ruralArea).authority).toBe('LGED')
    expect(resolveAuthority(roadMatch({ roadClass: 'village_b' }), ruralArea).authority).toBe('LGED')
  })

  test('falls back to the city corporation when no road segment matched', () => {
    const assignment = resolveAuthority(null, dhakaNorthArea)

    expect(assignment.authority).toBe('CITY_CORPORATION')
    expect(assignment.confidence).toBeLessThan(0.5)
  })

  test('reports UNKNOWN when neither road nor local body is known', () => {
    const unknownArea: AdminArea = {
      divisionName: null,
      districtName: null,
      upazilaName: null,
      cityCorporation: null,
      pourashava: null,
    }

    expect(resolveAuthority(null, unknownArea).authority).toBe('UNKNOWN')
  })

  test('lowers confidence as the matched road gets further from the pothole', () => {
    const near = resolveAuthority(roadMatch({ distanceM: 2 }), ruralArea)
    const far = resolveAuthority(roadMatch({ distanceM: 45 }), ruralArea)

    expect(far.confidence).toBeLessThan(near.confidence)
  })

  test('ignores a road segment that is implausibly far away', () => {
    // 200 m from the nearest known road means the match tells us nothing.
    const assignment = resolveAuthority(roadMatch({ roadClass: 'national', distanceM: 200 }), dhakaNorthArea)

    expect(assignment.authority).toBe('CITY_CORPORATION')
  })

  test('carries the matched road identity through to the assignment', () => {
    const assignment = resolveAuthority(roadMatch(), ruralArea)

    expect(assignment.roadCode).toBe('N5')
    expect(assignment.roadName).toBe('Dhaka-Aricha Highway')
  })
})
