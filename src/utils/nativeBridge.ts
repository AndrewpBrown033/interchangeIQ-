import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export const isNativePlatform = (): boolean => {
  return Capacitor.isNativePlatform();
};

export const getPlatform = (): string => {
  return Capacitor.getPlatform();
};

/**
 * Trigger native iOS/Android haptic feedback or fallback to navigator.vibrate on web
 */
export const triggerHaptic = async (
  type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' | 'selection' = 'medium'
) => {
  if (Capacitor.isNativePlatform()) {
    try {
      switch (type) {
        case 'light':
          await Haptics.impact({ style: ImpactStyle.Light });
          break;
        case 'medium':
          await Haptics.impact({ style: ImpactStyle.Medium });
          break;
        case 'heavy':
          await Haptics.impact({ style: ImpactStyle.Heavy });
          break;
        case 'success':
          await Haptics.notification({ type: NotificationType.Success });
          break;
        case 'warning':
          await Haptics.notification({ type: NotificationType.Warning });
          break;
        case 'error':
          await Haptics.notification({ type: NotificationType.Error });
          break;
        case 'selection':
          await Haptics.selectionChanged();
          break;
      }
      return;
    } catch {
      // Ignore if native haptic fails
    }
  }

  // Fallback to web navigator.vibrate if available
  if (typeof window !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (type === 'light' || type === 'selection') navigator.vibrate(25);
      else if (type === 'heavy' || type === 'error') navigator.vibrate([100, 50, 100]);
      else navigator.vibrate(60);
    } catch {
      // Ignore
    }
  }
};

/**
 * Initialize native device UI features when running inside an iOS/Android Capacitor wrapper
 */
export const initializeNativeDevice = async () => {
  if (!Capacitor.isNativePlatform()) return;

  const hideSplash = async () => {
    try {
      await SplashScreen.hide({ fadeOutDuration: 150 });
    } catch (err) {
      console.warn('[NativeBridge] Splash screen error:', err);
    }
  };

  await hideSplash();
  // Retry once after the native 200ms splash fade-in window in case the first hide fired early
  window.setTimeout(() => {
    void hideSplash();
  }, 300);

  try {
    // Set iOS status bar styling (dark text on light background)
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setOverlaysWebView({ overlay: true });
  } catch (err) {
    console.warn('[NativeBridge] Status bar error:', err);
  }
};
