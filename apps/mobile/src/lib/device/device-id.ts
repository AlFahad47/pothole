import { Preferences } from '@capacitor/preferences'

const DEVICE_ID_KEY = 'gorto.deviceId'

let cached: string | null = null

const generate = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/**
 * A stable, anonymous identifier for this installation.
 *
 * The server counts *distinct devices* before publishing a pothole, so that no
 * single handset can mark a road as damaged on its own. That count needs
 * something stable to group by.
 *
 * This is a random value generated on the device — not a hardware id, ad id or
 * anything tied to the person. The server hashes it again before storing, so
 * even this random value is never kept in the clear. It resets if the app is
 * reinstalled, which is fine: the only cost is that older reports from this
 * handset stop being recognised as coming from the same one.
 */
export const getDeviceId = async (): Promise<string> => {
  if (cached) return cached

  const stored = await Preferences.get({ key: DEVICE_ID_KEY })
  if (stored.value) {
    cached = stored.value
    return cached
  }

  const created = generate()
  await Preferences.set({ key: DEVICE_ID_KEY, value: created })
  cached = created

  return created
}
