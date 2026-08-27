import { describe, expect, test } from 'vitest'
import {
  FrameBuffer,
  LOOKBACK_MS,
  MAX_FRAME_AGE_MS,
  frameForJolt,
  type BufferedFrame,
} from '../src/features/capture/frame-buffer'

const frame = (at: number): BufferedFrame => ({ blob: new Blob([`${at}`]), at })

describe('frameForJolt', () => {
  test('returns null when nothing was captured', () => {
    expect(frameForJolt([], 10_000)).toBeNull()
  })

  test('picks the frame from just before the strike, not the newest one', () => {
    // The newest frame shows tarmac under the wheel; the useful one is older.
    const frames = [frame(9_000), frame(9_300), frame(9_600), frame(9_950)]

    expect(frameForJolt(frames, 10_000)?.at).toBe(9_300)
  })

  test('never returns a frame captured after the strike', () => {
    const frames = [frame(9_000), frame(10_400)]

    const chosen = frameForJolt(frames, 10_000)
    expect(chosen?.at).toBe(9_000)
  })

  test('honours a custom lookback', () => {
    const frames = [frame(9_000), frame(9_500), frame(9_800)]

    expect(frameForJolt(frames, 10_000, 200)?.at).toBe(9_800)
  })

  test('refuses a frame that is too old to show the same road', () => {
    const stale = [frame(10_000 - MAX_FRAME_AGE_MS - 500)]

    expect(frameForJolt(stale, 10_000)).toBeNull()
  })

  test('uses a sensible default lookback', () => {
    const frames = [frame(10_000 - LOOKBACK_MS)]

    expect(frameForJolt(frames, 10_000)).not.toBeNull()
  })
})

describe('FrameBuffer', () => {
  test('starts empty', () => {
    expect(new FrameBuffer().size).toBe(0)
  })

  test('keeps only the most recent frames', () => {
    const buffer = new FrameBuffer()
    for (let i = 0; i < 40; i += 1) buffer.push(new Blob(['x']), i * 250)

    expect(buffer.size).toBe(12)
  })

  test('still finds the right frame after wrapping', () => {
    const buffer = new FrameBuffer()
    for (let i = 0; i < 40; i += 1) buffer.push(new Blob([`${i}`]), i * 250)

    // Last frame is at 9750; a strike at 10000 should reach ~700ms back.
    const chosen = buffer.forJolt(10_000)
    expect(chosen).not.toBeNull()
    expect(chosen!.at).toBeLessThanOrEqual(9_500)
  })

  test('drops everything on clear', () => {
    const buffer = new FrameBuffer()
    buffer.push(new Blob(['x']), 1_000)
    buffer.clear()

    expect(buffer.size).toBe(0)
    expect(buffer.forJolt(1_500)).toBeNull()
  })
})
