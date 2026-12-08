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

const portalHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PRIME X CYBERCORE™ — Official Portal</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      font-family: 'Segoe UI', system-ui, sans-serif;
      background: radial-gradient(circle at 20% 20%, #0f172a, #050811 65%);
      color: #f1f5f9;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: rgba(10, 16, 31, 0.94);
      border: 1px solid #1b2844;
      border-top: 2px solid #22d3ee;
      border-radius: 16px;
      padding: 34px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72);
    }
    .top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
      gap: 10px;
      flex-wrap: wrap;
    }
    .badge {
      font-size: 11px;
      font-weight: 700;
      color: #22d3ee;
      background: rgba(34, 211, 238, 0.12);
      border: 1px solid rgba(34, 211, 238, 0.3);
      padding: 4px 10px;
      border-radius: 999px;
    }
    .watermark {
      font-family: Consolas, monospace;
      font-size: 10.5px;
      letter-spacing: 1.4px;
      color: #22d3ee;
      opacity: 0.72;
    }
    h1 {
      font-size: 28px;
      letter-spacing: 1px;
      margin-bottom: 10px;
      background: linear-gradient(90deg, #22d3ee, #818cf8);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    p {
      font-size: 14px;
      color: #94a3b8;
      line-height: 1.6;
      margin-bottom: 22px;
    }
    .features {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 24px;
    }
    .feat {
      background: #111a2e;
      border: 1px solid #1b2844;
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 12px;
      color: #cbd5e1;
    }
    .feat strong { color: #22d3ee; display: block; margin-bottom: 3px; }
    .btn-primary {
      display: block;
      width: 100%;
      text-align: center;
      text-decoration: none;
      padding: 14px 18px;
      border-radius: 10px;
      font-weight: 700;
      font-size: 14px;
      background: linear-gradient(90deg, #0891b2, #4f46e5);
      color: #ffffff;
      transition: filter 0.15s ease;
    }
    .btn-primary:hover { filter: brightness(1.1); }
    .meta {
      margin-top: 18px;
      font-size: 11.5px;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="top-row">
      <span class="badge" id="verBadge">RELEASE v${version}</span>
      <span class="watermark">Prime-X-Cybercore TM</span>
    </div>
    <h1>PRIME X CYBERCORE™</h1>
    <p>
      Clean Chrome-style 15-tab multi-account Windows browser engineered for simultaneous trading charts, Chrome MV3 extensions, per-tab downloads &amp; proxies, and automatic OTA updates.
    </p>
    <div class="features">
      <div class="feat"><strong>Up to 15 Tabs</strong>Shared or isolated sessions per tab</div>
      <div class="feat"><strong>Auto-Update Ready</strong>1-click Update &amp; Restart from live host</div>
      <div class="feat"><strong>Chrome MV3 Extensions</strong>Developer Mode, Load Unpacked &amp; toolbar popups</div>
      <div class="feat"><strong>Encrypted Core</strong>AES-256-GCM vault &amp; tamper protection</div>
    </div>
    <a class="btn-primary" id="installerBtn" href="./updates/${setupName}">
      Download PRIME X CYBERCORE™ v${version} (.exe)
    </a>
    <div class="meta">Windows 10 / 11 (x64) • Built by Prime-X-Cybercore TM</div>
  </div>
  <script>
    fetch('./updates/version.json', { cache: 'no-store' })
      .then((r) => r.json())
      .then((v) => {
        document.getElementById('verBadge').textContent = 'RELEASE v' + v.version;
        document.getElementById('installerBtn').href = v.installerFile;
      })
      .catch(() => {});
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(hostDir, 'index.html'), portalHtml, 'utf-8');
console.log('[prepare-host] Single-exe host portal & auto-update feed ready in host-portal/');
