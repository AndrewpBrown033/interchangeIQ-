import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.interchangeiq.app',
  appName: 'InterchangeIQ',
  webDir: 'dist',
  backgroundColor: '#f8fafc',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor'
  },
  ios: {
    backgroundColor: '#f8fafc',
    contentInset: 'automatic',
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
