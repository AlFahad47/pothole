import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraState = 'idle' | 'starting' | 'ready' | 'denied' | 'error'

/** Capture resolution requested from the rear camera. */
const CAPTURE_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
  },
  audio: false,
}

/**
 * Live rear-camera preview.
 *
 * Uses `getUserMedia` rather than a native preview plugin so frames can be
 * pulled straight onto a canvas for inference, with one code path on Android
 * and iOS.
 */
export const useCameraStream = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [state, setState] = useState<CameraState>('idle')
  const [error, setError] = useState<string | null>(null)

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setState('idle')
  }, [])

  const start = useCallback(async () => {
    if (streamRef.current) return
    setState('starting')
    setError(null)

    try {
      const stream = await navigator.mediaDevices.getUserMedia(CAPTURE_CONSTRAINTS)
      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      setState('ready')
    } catch (cause) {
      const denied = cause instanceof DOMException && cause.name === 'NotAllowedError'
      setState(denied ? 'denied' : 'error')
      setError(
        denied
          ? 'Camera permission is needed to spot potholes.'
          : cause instanceof Error
            ? cause.message
            : 'The camera could not be opened.',
      )
    }
  }, [])

  useEffect(() => stop, [stop])

  return { videoRef, state, error, start, stop }
}
