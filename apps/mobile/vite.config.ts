import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5173 },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          // Keep the ONNX runtime and the map out of the first paint; both are
          // loaded lazily and only when actually needed.
          ort: ['onnxruntime-web/wasm'],
          map: ['maplibre-gl'],
        },
      },
    },
  },
})
