import { useEffect, useRef, useState } from 'react'
import maplibregl, { type Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { clusterObservations, type ObservationCluster, type Severity } from '@gorto/core'
import { db } from '../../lib/db/schema'
import { DEFAULT_CENTRE, DEFAULT_ZOOM, OSM_BASEMAP } from './basemap'

const SEVERITY_COLOUR: Record<Severity, string> = {
  minor: '#6ba4ff',
  moderate: '#f2c14e',
  severe: '#f5843c',
  critical: '#ef4d4d',
}

/** Marker radius in pixels, so worse potholes read as bigger dots. */
const MARKER_SIZE: Record<Severity, number> = {
  minor: 10,
  moderate: 14,
  severe: 18,
  critical: 22,
}

const addMarker = (map: MapLibreMap, cluster: ObservationCluster): maplibregl.Marker => {
  const dot = document.createElement('div')
  const size = MARKER_SIZE[cluster.severity]

  Object.assign(dot.style, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    background: SEVERITY_COLOUR[cluster.severity],
    border: '2px solid rgba(0,0,0,0.45)',
  })

  return new maplibregl.Marker({ element: dot })
    .setLngLat([cluster.point.lon, cluster.point.lat])
    .setPopup(
      new maplibregl.Popup({ offset: size }).setText(
        `${cluster.severity} · ${cluster.observationCount} sighting(s)`,
      ),
    )
    .addTo(map)
}

export const MapScreen = () => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_BASEMAP,
      center: DEFAULT_CENTRE,
      zoom: DEFAULT_ZOOM,
    })
    mapRef.current = map

    void (async () => {
      const clusters = clusterObservations(await db.observations.toArray())
      setCount(clusters.length)
      clusters.forEach((cluster) => addMarker(map, cluster))

      if (clusters[0]) {
        map.easeTo({ center: [clusters[0].point.lon, clusters[0].point.lat], zoom: 15 })
      }
    })()

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="screen" style={{ paddingBottom: 8 }}>
        <h1 className="screen__title">মানচিত্র</h1>
        <p className="screen__subtitle">{count} potholes mapped from this device</p>
      </div>
      <div ref={containerRef} className="map" style={{ flex: 1 }} />
    </div>
  )
}
