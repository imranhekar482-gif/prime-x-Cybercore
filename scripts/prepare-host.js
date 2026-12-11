const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const version = pkg.version || '1.0.0';

const releaseDir = path.join(rootDir, 'release');
const hostDir = path.join(rootDir, 'host-portal');
const updatesDir = path.join(hostDir, 'updates');

fs.mkdirSync(updatesDir, { recursive: true });

const setupName = `Prime-X-Cybercore-Setup-${version}.exe`;
const blockmapName = `${setupName}.blockmap`;

// Clean old versioned installers/blockmaps so host-portal/updates only ships current release
for (const existing of fs.readdirSync(updatesDir)) {
  if (/^Prime-X-(Shadow|Cybercore).*\.exe(\.blockmap)?$/i.test(existing) && existing !== setupName && existing !== blockmapName) {
    fs.rmSync(path.join(updatesDir, existing), { force: true });
  }
}

const filesToCopy = [
  'latest.yml',
  setupName,
  blockmapName
];

for (const file of filesToCopy) {
  const src = path.join(releaseDir, file);
  const dst = path.join(updatesDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
    console.log(`[prepare-host] Copied updates/${file}`);
  }
}

const versionMeta = {
  product: 'PRIME X CYBERCORE™',
  watermark: 'Prime-X-Cybercore TM',
  version,
  installerFile: `./updates/${setupName}`,
  updatedAt: new Date().toISOString()
};

fs.writeFileSync(
  path.join(updatesDir, 'version.json'),
  JSON.stringify(versionMeta, null, 2),
  'utf-8'
);

const logoSvg = fs.readFileSync(path.join(rootDir, 'build', 'logo.svg'), 'utf-8').trim();
fs.copyFileSync(path.join(rootDir, 'build', 'logo.svg'), path.join(hostDir, 'logo.svg'));
const installerPath = path.join(updatesDir, setupName);
const sizeMb = fs.existsSync(installerPath) ? Math.round(fs.statSync(installerPath).size / 1048576) : 0;

const portalHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PRIME X CYBERCORE — Browser for Windows</title>
  <meta name="description" content="A fast browser for Windows with separate logins per tab, Chrome extensions and a private vault." />
  <link rel="icon" href="./logo.svg" type="image/svg+xml" />
  <style>
    :root { --bg: #fff; --ink: #1b1d22; --soft: #5b616e; --line: #e4e6eb; --blue: #1f5bee; --blue-press: #1749c9; color-scheme: light dark; }
    @media (prefers-color-scheme: dark) { :root { --bg: #121317; --ink: #eceef2; --soft: #a0a6b3; --line: #292c34; --blue: #2f6bea; --blue-press: #1f5bee; } }
    * { box-sizing: border-box; margin: 0; }
    body { font: 16px/1.6 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif; background: var(--bg); color: var(--ink); }
    .wrap { max-width: 920px; margin: 0 auto; padding: 0 24px; }
    header { display: flex; align-items: center; gap: 10px; padding: 22px 0; font-weight: 600; font-size: 15px; }
    header svg { width: 26px; height: 26px; }
    .hero { padding: 72px 0 80px; text-align: center; }
    .hero svg { width: 104px; height: 104px; }
    h1 { font-size: clamp(32px, 6vw, 50px); line-height: 1.12; letter-spacing: -0.02em; font-weight: 650; margin: 30px auto 16px; max-width: 15em; text-wrap: balance; }
    .hero p { color: var(--soft); font-size: 18px; max-width: 34em; margin: 0 auto 32px; text-wrap: pretty; }
    .btn { display: inline-block; background: var(--blue); color: #fff; text-decoration: none; font-weight: 600; padding: 13px 28px; border-radius: 10px; }
    .btn:hover { background: var(--blue-press); }
    .btn:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px; }
    .meta { color: var(--soft); font-size: 14px; margin-top: 14px; }
    dl { border-top: 1px solid var(--line); padding: 44px 0 60px; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 32px 56px; }
    dt { font-weight: 600; margin-bottom: 4px; }
    dd { margin: 0; color: var(--soft); font-size: 15px; }
    footer { border-top: 1px solid var(--line); padding: 22px 0 40px; color: var(--soft); font-size: 13.5px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>${logoSvg}<span>PRIME X CYBERCORE</span></header>
    <main>
      <section class="hero">
        ${logoSvg}
        <h1>Every account open at once, in one browser</h1>
        <p>Keep up to 15 tabs side by side, each with its own login. Your Chrome extensions come along.</p>
        <a class="btn" id="installerBtn" href="./updates/${setupName}">Download for Windows</a>
        <div class="meta"><span id="ver">Version ${version}</span>${sizeMb ? ` · ${sizeMb} MB` : ''} · Windows 10 and 11, 64-bit</div>
      </section>
      <dl>
        <div><dt>Separate logins per tab</dt><dd>Stay signed in to several accounts on the same site, or share one login across all tabs.</dd></div>
        <div><dt>Chrome extensions</dt><dd>Load Manifest V3 extensions and use them from the toolbar.</dd></div>
        <div><dt>Private vault and lock</dt><dd>Hide apps and notes in an encrypted vault, and lock the whole window with a PIN.</dd></div>
        <div><dt>Updates itself</dt><dd>New versions download in the background. Restart when it suits you.</dd></div>
      </dl>
    </main>
    <footer>© 2026 Prime-X-Cybercore</footer>
  </div>
  <script>
    fetch('./updates/version.json', { cache: 'no-store' })
      .then((r) => r.json())
      .then((v) => {
        document.getElementById('ver').textContent = 'Version ' + v.version;
        document.getElementById('installerBtn').href = v.installerFile;
      })
      .catch(() => {});
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(hostDir, 'index.html'), portalHtml, 'utf-8');
console.log('[prepare-host] Single-exe host portal & auto-update feed ready in host-portal/');
