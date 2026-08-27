import { useEffect, useState } from 'react'
import { discardSyncedImages, retryFailedObservations } from '../../lib/db/queue'
import { isWifiOnly, setWifiOnly } from '../../lib/sync/sync-service'
import { useSyncStatus } from './useSyncStatus'

const asMegabytes = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

export const SettingsScreen = () => {
  const { status, busy, lastResult, refresh, syncNow } = useSyncStatus()
  const [wifiOnly, setWifiOnlyState] = useState(true)
  const [freed, setFreed] = useState<number | null>(null)

  useEffect(() => {
    void isWifiOnly().then(setWifiOnlyState)
  }, [])

  const toggleWifiOnly = async (enabled: boolean) => {
    setWifiOnlyState(enabled)
    await setWifiOnly(enabled)
  }

  const retryFailed = async () => {
    const revived = await retryFailedObservations()
    setFreed(null)
    await refresh()
    if (revived > 0) await syncNow()
  }

  const clearImages = async () => {
    setFreed(await discardSyncedImages())
    await refresh()
  }

  return (
    <div className="screen">
      <h1 className="screen__title">সেটিংস</h1>
      <p className="screen__subtitle">Settings &amp; sync</p>

      <div className="card">
        <label className="row">
          <span>
            <strong>শুধু ওয়াইফাইতে আপলোড</strong>
            <br />
            <span className="hint">
              Upload on WiFi only. Turn off to use mobile data — photos are
              roughly 100–300 KB each.
            </span>
          </span>
          <input
            type="checkbox"
            checked={wifiOnly}
            onChange={(event) => void toggleWifiOnly(event.target.checked)}
          />
        </label>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row">
          <span>অপেক্ষমাণ · Waiting to upload</span>
          <strong>{status.pending}</strong>
        </div>
        <div className="row">
          <span>আপলোড হয়েছে · Uploaded</span>
          <strong>{status.synced}</strong>
        </div>
        {status.stuck > 0 && (
          <div className="row">
            <span style={{ color: 'var(--critical)' }}>ব্যর্থ · Failed permanently</span>
            <strong style={{ color: 'var(--critical)' }}>{status.stuck}</strong>
          </div>
        )}
        <div className="row">
          <span>ছবি সংরক্ষিত · Photos stored</span>
          <strong>
            {status.storedImages} ({asMegabytes(status.storedBytes)})
          </strong>
        </div>
      </div>

      <button
        className="button"
        style={{ marginTop: 12 }}
        onClick={() => void syncNow()}
        disabled={busy || status.pending === 0}
      >
        {busy ? 'আপলোড হচ্ছে…' : 'এখনই আপলোড করুন · Sync now'}
      </button>

      {status.stuck > 0 && (
        <button
          className="button button--quiet"
          style={{ marginTop: 12 }}
          onClick={() => void retryFailed()}
          disabled={busy}
        >
          ব্যর্থগুলো আবার চেষ্টা করুন · Retry {status.stuck} failed
        </button>
      )}

      {lastResult && (
        <p className="notice" style={{ marginTop: 12 }}>
          {lastResult.skipped
            ? 'Skipped: no WiFi connection. Turn off "WiFi only" to use mobile data.'
            : `Uploaded ${lastResult.uploaded}, failed ${lastResult.failed}.`}
        </p>
      )}

      {status.storedImages > 0 && (
        <button
          className="button button--quiet"
          style={{ marginTop: 12 }}
          onClick={() => void clearImages()}
        >
          আপলোড হওয়া ছবি মুছুন · Free up space
        </button>
      )}

      {freed !== null && <p className="notice" style={{ marginTop: 12 }}>{freed} photos removed.</p>}
    </div>
  )
}
