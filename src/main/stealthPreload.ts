import { webFrame } from 'electron';

const patchScript = `(() => {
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

try {
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    void webFrame.executeJavaScript(patchScript, true).catch(() => undefined);
  }
} catch {
  // Ignore
}
