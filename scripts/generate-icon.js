// Draws the app icon from build/logo.svg.  Run: npx electron scripts/generate-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const buildDir = path.join(__dirname, '..', 'build');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];

function packIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e[0] = e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(buildDir, 'logo.svg'), 'utf-8');
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<body>');
  const images = [];
  for (const size of SIZES) {
    const url = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';
      await img.decode();
      const big = document.createElement('canvas');
      big.width = big.height = ${size} * 4;
      big.getContext('2d').drawImage(img, 0, 0, big.width, big.height);
      const c = document.createElement('canvas');
      c.width = c.height = ${size};
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(big, 0, 0, ${size}, ${size});
      return c.toDataURL('image/png');
    })()`);
    images.push({ size, png: Buffer.from(url.split(',')[1], 'base64') });
  }
  fs.writeFileSync(path.join(buildDir, 'icon.png'), images.at(-1).png);
  const ico = packIco(images);
  fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
  // Shortcuts use a separate file name so Windows does not keep showing the cached old icon
  fs.writeFileSync(path.join(buildDir, 'cybercore-v3.ico'), ico);
  app.quit();
});
