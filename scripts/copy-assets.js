const fs = require('fs');
const path = require('path');

const srcRenderer = path.join(__dirname, '..', 'src', 'renderer');
const distRenderer = path.join(__dirname, '..', 'dist', 'renderer');

fs.mkdirSync(distRenderer, { recursive: true });

// Dev builds replace preload.js, so a stale production seal from build:prod would fail the
// integrity check ("Application files were modified or corrupted"). Remove it here;
// build:prod regenerates a fresh seal after this step.
const distRoot = path.join(__dirname, '..', 'dist');
for (const sealed of ['core.vault', 'keyring.json']) {
  fs.rmSync(path.join(distRoot, sealed), { force: true });
}

for (const file of ['index.html', 'styles.css']) {
  const from = path.join(srcRenderer, file);
  const to = path.join(distRenderer, file);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, to);
  }
}

console.log('Copied renderer assets to dist/renderer');
