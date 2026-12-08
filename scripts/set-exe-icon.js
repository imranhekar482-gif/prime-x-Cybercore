const path = require('path');
const fs = require('fs');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[set-exe-icon] Missing exe or icon:', exePath, iconPath);
    return;
  }

  const { rcedit } = await import('rcedit');
  await rcedit(exePath, {
    icon: iconPath,
    'file-version': context.packager.appInfo.version,
    'product-version': context.packager.appInfo.version,
    'version-string': {
      ProductName: 'PRIME X CYBERCORE',
      FileDescription: 'PRIME X CYBERCORE™ — Chrome-Style Multi-Tab Browser',
      CompanyName: 'Prime-X-Cybercore TM',
      LegalCopyright: 'Copyright © 2026 Prime-X-Cybercore TM'
    }
  });

  console.log(`[set-exe-icon] Embedded Chrome-style icon into ${exeName}`);
};
