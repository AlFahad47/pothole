import { Suspense, lazy, useEffect } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { CaptureScreen } from './features/capture/CaptureScreen'
import { ReportsScreen } from './features/reports/ReportsScreen'
import { SettingsScreen } from './features/settings/SettingsScreen'

/** MapLibre is ~1 MB; it loads only when the map tab is opened. */
const MapScreen = lazy(async () => ({ default: (await import('./features/map/MapScreen')).MapScreen }))
import { startAutoSync } from './lib/sync/sync-service'

interface Tab {
  readonly to: string
  readonly bn: string
  readonly en: string
}

/** Bangla leads, English follows — the reverse of most government apps here. */
const TABS: readonly Tab[] = [
  { to: '/capture', bn: 'খুঁজুন', en: 'Detect' },
  { to: '/reports', bn: 'রিপোর্ট', en: 'Reports' },
  { to: '/map', bn: 'মানচিত্র', en: 'Map' },
  { to: '/settings', bn: 'সেটিংস', en: 'Settings' },
]

export const App = () => {
  // Drain whatever the last trip left behind as soon as a connection appears.
  useEffect(() => startAutoSync(), [])

  return (
  <div className="app">
    <main className="app__body">
      <Routes>
        <Route path="/" element={<Navigate to="/capture" replace />} />
        <Route path="/capture" element={<CaptureScreen />} />
        <Route path="/reports" element={<ReportsScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route
          path="/map"
          element={
            <Suspense fallback={<p className="screen__subtitle screen">মানচিত্র লোড হচ্ছে…</p>}>
              <MapScreen />
            </Suspense>
          }
        />
      </Routes>
    </main>

    <nav className="nav">
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to}>
          <span className="nav__bn">{tab.bn}</span>
          <span>{tab.en}</span>
        </NavLink>
      ))}
    </nav>
  </div>
  )
}
