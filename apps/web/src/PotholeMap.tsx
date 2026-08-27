import { useCallback, useEffect, useRef, useState } from 'react'
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Severity } from '@gorto/core'
import { fetchPotholes, type Pothole } from './api'

const SEVERITY_COLOUR: Record<Severity, string> = {
  minor: '#6ba4ff',
  moderate: '#f2c14e',
  severe: '#f5843c',
  critical: '#ef4d4d',
}

const MARKER_SIZE: Record<Severity, number> = {
  minor: 10,
  moderate: 14,
  severe: 18,
  critical: 24,
}

/** Dhaka. */
const DEFAULT_CENTRE: [number, number] = [90.4125, 23.8103]
const DEFAULT_ZOOM = 12

/** Below this zoom a viewport covers too much ground to be worth querying. */
const MIN_QUERY_ZOOM = 9

/** Wait for panning to settle before asking the server for new rows. */
const REFRESH_DEBOUNCE_MS = 400

const BASEMAP: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
}

interface Props {
  readonly onSelect: (pothole: Pothole) => void
  readonly onCountChange: (count: number) => void
}

export const PotholeMap = ({ onSelect, onCountChange }: Props) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const [problem, setProblem] = useState<string | null>(null)

  const refresh = useCallback(
    async (map: MapLibreMap) => {
      if (map.getZoom() < MIN_QUERY_ZOOM) return

      const bounds = map.getBounds()
      try {
        const potholes = await fetchPotholes({
          minLon: bounds.getWest(),
          minLat: bounds.getSouth(),
          maxLon: bounds.getEast(),
          maxLat: bounds.getNorth(),
        })

        markersRef.current.forEach((marker) => marker.remove())
        markersRef.current = potholes.map((pothole) => {
          const dot = document.createElement('button')
          const size = MARKER_SIZE[pothole.severity]
          dot.className = 'marker'
          dot.setAttribute('aria-label', `${pothole.severity} pothole`)
          Object.assign(dot.style, {
            width: `${size}px`,
            height: `${size}px`,
            background: SEVERITY_COLOUR[pothole.severity],
          })
          dot.addEventListener('click', () => onSelect(pothole))

          return new maplibregl.Marker({ element: dot })
            .setLngLat([pothole.lon, pothole.lat])
            .addTo(map)
        })

        onCountChange(potholes.length)
        setProblem(null)
      } catch (cause) {
        setProblem(cause instanceof Error ? cause.message : 'Could not load map data.')
      }
    },
    [onCountChange, onSelect],
  )

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP,
      center: DEFAULT_CENTRE,
      zoom: DEFAULT_ZOOM,
    })
    map.addControl(new maplibregl.NavigationControl(), 'top-right')
    mapRef.current = map

    let timer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void refresh(map), REFRESH_DEBOUNCE_MS)
    }

    // Fetch immediately rather than waiting for 'load': that event depends on
    // basemap tiles arriving, and pothole data is useful even when the tile
    // server is slow, blocked or unreachable.
    void refresh(map)
    map.on('load', () => void refresh(map))
    map.on('moveend', scheduleRefresh)

    return () => {
      if (timer) clearTimeout(timer)
      map.remove()
      mapRef.current = null
    }
  }, [refresh])

  return (
    <>
      <div ref={containerRef} className="map" />
      {problem && <p className="banner">{problem}</p>}
    </>
  )
}
