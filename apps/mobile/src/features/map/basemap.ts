import type { StyleSpecification } from 'maplibre-gl'

/**
 * Keyless raster basemap for development.
 *
 * OpenStreetMap's public tiles are rate-limited and not licensed for a
 * production app — before launch, swap `tiles` for a self-hosted or paid
 * provider. Kept in one place so that is a one-line change.
 */
export const OSM_BASEMAP: StyleSpecification = {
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

/** Dhaka, so the map opens somewhere useful before the first fix arrives. */
export const DEFAULT_CENTRE: [number, number] = [90.4125, 23.8103]
export const DEFAULT_ZOOM = 11
