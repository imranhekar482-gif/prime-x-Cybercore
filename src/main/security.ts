import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

export interface KeyringManifest {
  version: number;
  seal: string;
  iv: string;
  tag: string;
  wrappedKey: string;
}

export interface VaultPayload {
  'main-core.js': string;
  'index.html': string;
  'styles.css': string;
  'renderer.js': string;
}

interface EncryptedVaultFile {
  iv: string;
  tag: string;
  data: string;
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export class SecurityVaultManager {
  private vaultPath: string;
  private keyringPath: string;
  private preloadPath: string;
  private unlockedPayload: VaultPayload | null = null;

  constructor() {
    const distRoot = path.join(__dirname, '..');
    this.vaultPath = path.join(distRoot, 'core.vault');
    this.keyringPath = path.join(distRoot, 'keyring.json');
    this.preloadPath = path.join(__dirname, 'preload.js');
  }

  public isVaultPresent(): boolean {
    return fs.existsSync(this.vaultPath) && fs.existsSync(this.keyringPath);
  }

  public isUnlocked(): boolean {
    return this.unlockedPayload !== null;
  }

  public getAsset(name: keyof VaultPayload): string | null {
    return this.unlockedPayload ? this.unlockedPayload[name] : null;
  }

  /**
   * Silently verifies file integrity & decrypts core.vault in memory.
   * If preload.js, core.vault, or keyring.json has been altered by 1+ bytes,
   * the cryptographic KEK mismatch fails AES-256-GCM authentication.
   */
  public unlockSilent(): { ok: boolean; error?: string } {
    if (!this.isVaultPresent()) {
      return { ok: true }; // Dev mode without vault
    }

    try {
      if (!fs.existsSync(this.preloadPath)) {
        return { ok: false, error: 'Integrity verification failed: preload missing.' };
      }

      const preloadHash = sha256File(this.preloadPath);
      const vaultHash = sha256File(this.vaultPath);
      const keyring = JSON.parse(fs.readFileSync(this.keyringPath, 'utf-8')) as KeyringManifest;

      const kek = crypto
        .createHash('sha256')
        .update(`${keyring.seal}:${preloadHash}:${vaultHash}`)
        .digest();

      const keyDecipher = crypto.createDecipheriv(
        'aes-256-gcm',
        kek,
        Buffer.from(keyring.iv, 'hex')
      );
      keyDecipher.setAuthTag(Buffer.from(keyring.tag, 'hex'));
      const vaultKey = Buffer.concat([
        keyDecipher.update(Buffer.from(keyring.wrappedKey, 'hex')),
        keyDecipher.final()
      ]);

      const vaultFile = JSON.parse(
        fs.readFileSync(this.vaultPath, 'utf-8')
      ) as EncryptedVaultFile;

      const vaultDecipher = crypto.createDecipheriv(
        'aes-256-gcm',
        vaultKey,
        Buffer.from(vaultFile.iv, 'hex')
      );
      vaultDecipher.setAuthTag(Buffer.from(vaultFile.tag, 'hex'));
      const compressed = Buffer.concat([
        vaultDecipher.update(Buffer.from(vaultFile.data, 'hex')),
        vaultDecipher.final()
      ]);

      const payloadJson = zlib.inflateSync(compressed).toString('utf-8');
      this.unlockedPayload = JSON.parse(payloadJson) as VaultPayload;
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'PRIME X CYBERCORE™ Integrity Check Failed: Application files were modified or corrupted.'
      };
    }
  }
}
