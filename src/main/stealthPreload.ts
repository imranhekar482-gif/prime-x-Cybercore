import { webFrame } from 'electron';

const googleAuthPatchScript = `(() => {
  try {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true });
    Object.defineProperty(window, 'chrome', { get: () => undefined, configurable: true });
    if (window.PublicKeyCredential) {
      PublicKeyCredential.isConditionalMediationAvailable = async () => false;
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => false;
    }
    if (navigator.credentials && typeof navigator.credentials.get === 'function') {
      const origGet = navigator.credentials.get.bind(navigator.credentials);
      navigator.credentials.get = function (options) {
        if (options && options.publicKey) {
          return Promise.reject(new DOMException('Passkey disabled', 'NotAllowedError'));
        }
        return origGet(options);
      };
    }
  } catch {}
})();`;

const chromePatchScript = `(() => {
  try {
    if (navigator.webdriver) {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
    }
    const uad = navigator.userAgentData;
    if (uad && Array.isArray(uad.brands) && !uad.brands.some((b) => b.brand === 'Google Chrome')) {
      const brands = [
        { brand: 'Not:A-Brand', version: '99' },
        { brand: 'Google Chrome', version: '144' },
        { brand: 'Chromium', version: '144' }
      ];
      const fullVersionList = [
        { brand: 'Not:A-Brand', version: '99.0.0.0' },
        { brand: 'Google Chrome', version: '144.0.0.0' },
        { brand: 'Chromium', version: '144.0.0.0' }
      ];
      const origGetHighEntropy = uad.getHighEntropyValues.bind(uad);
      const patched = Object.create(Object.getPrototypeOf(uad), {
        brands: { get: () => brands, enumerable: true },
        mobile: { get: () => false, enumerable: true },
        platform: { get: () => 'Windows', enumerable: true },
        getHighEntropyValues: {
          value: async (hints) => {
            const res = await origGetHighEntropy(hints);
            if (res && typeof res === 'object') {
              if ('brands' in res) res.brands = brands;
              if ('fullVersionList' in res) res.fullVersionList = fullVersionList;
              if ('uaFullVersion' in res) res.uaFullVersion = '144.0.0.0';
            }
            return res;
          }
        },
        toJSON: { value: () => ({ brands, mobile: false, platform: 'Windows' }) }
      });
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => patched, configurable: true });
    }
  } catch {}
})();`;

function isGoogleAuthHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'accounts.google.com' ||
    h.endsWith('.accounts.google.com') ||
    h === 'accounts.youtube.com' ||
    h === 'signin.google.com' ||
    h === 'myaccount.google.com'
  );
}

try {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    const script = isGoogleAuthHost(location.hostname) ? googleAuthPatchScript : chromePatchScript;
    void webFrame.executeJavaScript(script, true).catch(() => undefined);
  }
} catch {
  // Ignore
}
