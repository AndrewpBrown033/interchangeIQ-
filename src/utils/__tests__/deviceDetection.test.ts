import { describe, it, expect } from 'vitest';
import { isIPhoneDevice } from '../deviceDetection';

describe('isIPhoneDevice', () => {
  it('returns true for iPhone Safari and Capacitor iOS WKWebView user agents', () => {
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        maxTouchPoints: 5,
        screenWidth: 393,
        screenHeight: 852,
      })
    ).toBe(true);

    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        platform: 'iPhone',
        maxTouchPoints: 5,
        screenWidth: 430,
        screenHeight: 932,
      })
    ).toBe(true);
  });

  it('returns true for iPhone in Safari Request Desktop Website mode using screen bounds', () => {
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        screenWidth: 390,
        screenHeight: 844,
      })
    ).toBe(true);
  });

  it('returns false for all iPads (legacy iPad UA and modern iPadOS Macintosh UA)', () => {
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
        platform: 'iPad',
        maxTouchPoints: 5,
        screenWidth: 768,
        screenHeight: 1024,
      })
    ).toBe(false);

    // Modern iPadOS reports Macintosh + maxTouchPoints: 5
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        screenWidth: 820,
        screenHeight: 1180,
      })
    ).toBe(false);

    // iPad Mini (744x1133)
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        screenWidth: 744,
        screenHeight: 1133,
      })
    ).toBe(false);

    // Even if an iPad somehow spoofed an iPhone UA token, >=680px screen prevents misclassification
    expect(
      isIPhoneDevice({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        screenWidth: 1024,
        screenHeight: 768,
      })
    ).toBe(false);
  });

  it('returns false for desktop browsers and Android phones', () => {
    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        platform: 'MacIntel',
        maxTouchPoints: 0,
        screenWidth: 1440,
        screenHeight: 900,
      })
    ).toBe(false);

    expect(
      isIPhoneDevice({
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
        screenWidth: 412,
        screenHeight: 915,
      })
    ).toBe(false);
  });
});
