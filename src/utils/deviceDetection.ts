export interface DeviceDetectionEnv {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  screenWidth?: number;
  screenHeight?: number;
  search?: string;
}

/**
 * Detects whether the current device is an iPhone (Safari or Capacitor iOS WKWebView),
 * while explicitly returning false for iPads (including modern iPadOS reporting "Macintosh"),
 * desktop browsers, and Android devices.
 */
export function isIPhoneDevice(customEnv?: DeviceDetectionEnv): boolean {
  const hasWindow = typeof window !== 'undefined';
  const hasNavigator = typeof navigator !== 'undefined';

  if (!customEnv && (!hasWindow || !hasNavigator)) {
    return false;
  }

  const search =
    customEnv?.search ?? (hasWindow ? window.location?.search || '' : '');
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const override = params.get('device');
      if (override === 'iphone') return true;
      if (override === 'ipad' || override === 'desktop') return false;
    } catch {
      // ignore invalid query strings
    }
  }

  const ua = customEnv?.userAgent ?? (hasNavigator ? navigator.userAgent || '' : '');
  const platform = customEnv?.platform ?? (hasNavigator ? navigator.platform || '' : '');
  const maxTouchPoints =
    customEnv?.maxTouchPoints ?? (hasNavigator ? navigator.maxTouchPoints || 0 : 0);

  const screenWidth =
    customEnv?.screenWidth ?? (hasWindow && window.screen ? window.screen.width : 0);
  const screenHeight =
    customEnv?.screenHeight ?? (hasWindow && window.screen ? window.screen.height : 0);

  const shortestScreenSide =
    screenWidth > 0 && screenHeight > 0 ? Math.min(screenWidth, screenHeight) : 0;

  // Explicit iPad exclusions: never treat any iPad (even in portrait or desktop UA) as an iPhone.
  if (/iPad/i.test(ua) || /iPad/i.test(platform)) {
    return false;
  }

  // Every iPad (including iPad Mini 744px) has a shortest CSS pixel dimension >= 744px,
  // whereas every iPhone (SE through 16 Pro Max) is <= 440px.
  if (shortestScreenSide >= 680) {
    return false;
  }

  // Standard iPhone WebView / Safari user-agent or platform match
  if (/iPhone/i.test(ua) || /iPhone/i.test(platform)) {
    return true;
  }

  // Handle iPhone Safari when "Request Desktop Website" is enabled:
  // Safari reports "Macintosh" with maxTouchPoints > 1 just like iPadOS,
  // so differentiate by the physical iPhone screen dimension (< 550px).
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1 && shortestScreenSide > 0 && shortestScreenSide < 550) {
    return true;
  }

  return false;
}
