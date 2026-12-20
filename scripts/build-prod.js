const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { execSync } = require('child_process');
const esbuild = require('esbuild');
const JavaScriptObfuscator = require('javascript-obfuscator');

const rootDir = path.join(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const distMainDir = path.join(distDir, 'main');
const distRendererDir = path.join(distDir, 'renderer');

// Build-time private security keys (NEVER written in plaintext to dist/ or .exe)
const PRIVATE_SECURITY_SEED = [
  'TRIMRANQXT',
  'QNYP-MSWN-MRTJ-QDNF-FJBZ-LENC',
  'MFFZ-VLSK-XEUW-YJSQ-TSHA-SKXL',
  'NMJP-BNSY-UKKY-DZCE-HNFP-XUFC'
].join('|');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

console.log('[build-prod] 1/6 Cleaning dist directory...');
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distMainDir, { recursive: true });
fs.mkdirSync(distRendererDir, { recursive: true });

console.log('[build-prod] 2/6 Type-checking TypeScript...');
execSync('npx tsc --noEmit -p tsconfig.json', { cwd: rootDir, stdio: 'inherit' });

console.log('[build-prod] 3/6 Bundling & minifying bootstrap, mainCore, preload, and renderer...');
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'src', 'main', 'main.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron', 'electron-updater', './mainCore'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: path.join(distMainDir, 'main.js')
});

const mainCoreTmp = path.join(distMainDir, 'mainCore.tmp.js');
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'src', 'main', 'mainCore.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron', 'electron-chrome-extensions'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: mainCoreTmp
});

esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'src', 'main', 'preload.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: path.join(distMainDir, 'preload.js')
});

esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'src', 'main', 'stealthPreload.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: path.join(distMainDir, 'stealthPreload.js')
});

const rendererTmp = path.join(distRendererDir, 'renderer.tmp.js');
esbuild.buildSync({
  entryPoints: [path.join(rootDir, 'src', 'renderer', 'renderer.ts')],
  bundle: true,
  platform: 'browser',
  target: 'chrome140',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  outfile: rendererTmp
});

console.log('[build-prod] 4/6 Obfuscating all JavaScript bundles...');
const obfuscateOptions = {
  compact: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.25,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  log: false,
  numbersToExpressions: true,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  splitStrings: true,
  splitStringsChunkLength: 8,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayEncoding: ['rc4'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayThreshold: 0.85,
  transformObjectKeys: false,
  unicodeEscapeSequence: false
};

function obfuscateFile(inPath, outPath) {
  const code = fs.readFileSync(inPath, 'utf-8');
  const obf = JavaScriptObfuscator.obfuscate(code, obfuscateOptions).getObfuscatedCode();
  fs.writeFileSync(outPath, obf, 'utf-8');
  return obf;
}

obfuscateFile(path.join(distMainDir, 'main.js'), path.join(distMainDir, 'main.js'));
// Keep preload.js esbuild-minified (not RC4-obfuscated) so contextBridge.executeInMainWorld serializes <browser-action-list> cleanly; SHA-256 + HMAC still protects preload.js integrity.
const obfMainCore = obfuscateFile(mainCoreTmp, mainCoreTmp);
const obfRenderer = obfuscateFile(rendererTmp, rendererTmp);

// Verify obfuscated mainCore exports initCyberApp cleanly inside Function()
const testMod = { exports: {} };
const mockElectron = {
  app: { isReady: () => true, on: () => {}, getVersion: () => '2.5.6', getPath: () => '.', commandLine: { appendSwitch: () => {} } },
  BaseWindow: { getAllWindows: () => [] },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: {},
  Menu: class {},
  MenuItem: class {},
  nativeImage: { createFromPath: () => ({}) },
  protocol: { registerSchemesAsPrivileged: () => {} },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() },
  session: { defaultSession: { protocol: { isProtocolHandled: () => false, handle: () => {} } } },
  WebContentsView: {}
};
new Function('exports', 'require', 'module', '__filename', '__dirname', obfMainCore)(
  testMod.exports,
  (id) =>
    id === 'electron'
      ? mockElectron
      : id === 'electron-chrome-extensions'
        ? { ElectronChromeExtensions: class {} }
        : require(id),
  testMod,
  mainCoreTmp,
  distMainDir
);
if (typeof testMod.exports.initCyberApp !== 'function') {
  throw new Error('Build check failed: obfuscated mainCore did not export initCyberApp');
}

console.log('[build-prod] 5/6 Encrypting vault & sealing integrity HMAC...');
const htmlSrc = fs.readFileSync(path.join(rootDir, 'src', 'renderer', 'index.html'), 'utf-8');
const cssSrc = fs.readFileSync(path.join(rootDir, 'src', 'renderer', 'styles.css'), 'utf-8');
const cssMin = esbuild.transformSync(cssSrc, { loader: 'css', minify: true }).code;

const vaultPayload = JSON.stringify({
  'main-core.js': obfMainCore,
  'index.html': htmlSrc,
  'styles.css': cssMin,
  'renderer.js': obfRenderer
});

const compressedPayload = zlib.deflateSync(Buffer.from(vaultPayload, 'utf-8'), { level: 9 });
const vaultKey = crypto.randomBytes(32);
const vaultIv = crypto.randomBytes(12);
const vaultCipher = crypto.createCipheriv('aes-256-gcm', vaultKey, vaultIv);
const encryptedData = Buffer.concat([vaultCipher.update(compressedPayload), vaultCipher.final()]);
const vaultTag = vaultCipher.getAuthTag();

const vaultOutPath = path.join(distDir, 'core.vault');
fs.writeFileSync(
  vaultOutPath,
  JSON.stringify({
    iv: vaultIv.toString('hex'),
    tag: vaultTag.toString('hex'),
    data: encryptedData.toString('hex')
  }),
  'utf-8'
);

// Bind vault wrapping to live SHA-256 of preload.js + core.vault + HMAC from private seed
const preloadHash = sha256Buffer(fs.readFileSync(path.join(distMainDir, 'preload.js')));
const vaultHash = sha256Buffer(fs.readFileSync(vaultOutPath));
const hmacKey = crypto.createHash('sha256').update(PRIVATE_SECURITY_SEED).digest();
const seal = crypto
  .createHmac('sha256', hmacKey)
  .update(`${preloadHash}:${vaultHash}`)
  .digest('hex');

const kek = crypto
  .createHash('sha256')
  .update(`${seal}:${preloadHash}:${vaultHash}`)
  .digest();
const keyIv = crypto.randomBytes(12);
const keyCipher = crypto.createCipheriv('aes-256-gcm', kek, keyIv);
const wrappedKey = Buffer.concat([keyCipher.update(vaultKey), keyCipher.final()]);
const keyTag = keyCipher.getAuthTag();

fs.writeFileSync(
  path.join(distDir, 'keyring.json'),
  JSON.stringify({
    version: 2,
    seal,
    iv: keyIv.toString('hex'),
    tag: keyTag.toString('hex'),
    wrappedKey: wrappedKey.toString('hex')
  }),
  'utf-8'
);

console.log('[build-prod] 6/6 Removing plaintext renderer & core artifacts from dist...');
fs.rmSync(mainCoreTmp, { force: true });
fs.rmSync(distRendererDir, { recursive: true, force: true });

console.log('[build-prod] Encrypted vault & integrity seal ready (0 plaintext UI/core files, 0 source maps).');
