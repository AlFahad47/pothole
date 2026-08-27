import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'bd.gorto.app',
  appName: 'Gorto',
  webDir: 'dist',
  server: {
    // getUserMedia only works in a secure context, so the WebView must serve
    // the app from https://localhost rather than http://.
    androidScheme: 'https',
  },
  android: {
    // The app is served from https://localhost so getUserMedia has a secure
    // context. That makes every plain-HTTP call from the page "mixed content",
    // which the WebView blocks outright -- silently, so uploads simply never
    // leave the handset.
    //
    // Development talks to an API on the LAN over http, so this must be true
    // to sync at all. RELEASE BUILDS MUST SET THIS BACK TO false and serve the
    // API over HTTPS; leaving it on would let any plain-HTTP resource be
    // injected or tampered with in transit.
    allowMixedContent: true,
  },
  plugins: {
    Geolocation: {
      // Bangladesh street work needs the best fix the handset can give.
      enableHighAccuracy: true,
    },
  },
}

export default config
