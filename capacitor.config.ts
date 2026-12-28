import type { CapacitorConfig } from '@capacitor/cli';

const isTraining = process.env.CAPACITOR_APP_FLAVOR === 'training' || process.env.VITE_APP_FLAVOR === 'training';

const config: CapacitorConfig = {
  appId: isTraining ? 'com.interchangeiq.training' : 'com.interchangeiq.app',
  appName: isTraining ? 'InterchangeIQ-Training' : 'InterchangeIQ-Gameday',
  webDir: 'dist',
  backgroundColor: '#f8fafc',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor'
  },
  ios: {
    backgroundColor: '#f8fafc',
    // 'never': the web layer already handles safe areas via env(safe-area-inset-*),
    // so 'automatic' double-counted the notch and left a gap at the top.
    contentInset: 'never',
    preferredContentMode: 'mobile',
    handleApplicationURL: true
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      launchAutoHide: true,
      backgroundColor: '#0f172a',
      showSpinner: true,
      iosSpinnerStyle: 'large',
      spinnerColor: '#38bdf8',
      splashFullScreen: false,
      splashImmersive: false
    },
    StatusBar: {
      style: 'LIGHT',
      overlaysWebView: true
    }
  }
};

export default config;
