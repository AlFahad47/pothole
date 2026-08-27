import { afterEach, describe, expect, test, vi } from 'vitest'
import { createDetector } from '../src/lib/detector'

/**
 * Regression cover for a bug that made the app unusable: a dev server with SPA
 * fallback answers a missing model with 200 + text/html, the app believed real
 * weights existed, handed the runtime an HTML page, and the capture screen was
 * left permanently disabled with no error.
 */

const respondWith = (init: { ok: boolean; contentType?: string; contentLength?: string }) => {
  const headers = new Map([
    ['content-type', init.contentType ?? 'text/html'],
    ['content-length', init.contentLength ?? '0'],
  ])

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: init.ok,
      headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
    })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createDetector', () => {
  test('uses the mock when no model file is served', async () => {
    respondWith({ ok: false })

    expect((await createDetector()).modelId).toBe('mock-detector')
  })

  test('uses the mock when the server answers a missing model with an HTML page', async () => {
    // Vite's SPA fallback: 200 OK, but the body is index.html.
    respondWith({ ok: true, contentType: 'text/html', contentLength: '5000000' })

    expect((await createDetector()).modelId).toBe('mock-detector')
  })

  test('uses the mock when the response is far too small to be a model', async () => {
    respondWith({ ok: true, contentType: 'application/octet-stream', contentLength: '512' })

    expect((await createDetector()).modelId).toBe('mock-detector')
  })

  test('uses the mock when the network call throws outright', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )

    expect((await createDetector()).modelId).toBe('mock-detector')
  })

  test('never rejects, so the capture screen always receives a detector', async () => {
    // Looks like a real model, but the ONNX runtime cannot load it here; the
    // factory must still resolve rather than leaving the UI hanging.
    respondWith({ ok: true, contentType: 'application/octet-stream', contentLength: '10000000' })

    await expect(createDetector()).resolves.toBeDefined()
  })
})
