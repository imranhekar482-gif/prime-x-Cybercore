import { app } from 'electron';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SecretFileEntry, SecretNoteEntry } from '../shared/types';

interface SecretVaultIndex {
  pinHash?: string;
  pinSalt?: string;
  notes: SecretNoteEntry[];
  files: SecretFileEntry[];
}

interface EncryptedBlob {
  iv: string;
  tag: string;
  data: string;
}

export class SecretVaultStore {
  private rootDir: string;
  private filesDir: string;
  private indexPath: string;
  private key: Buffer;
  private data: SecretVaultIndex;

  constructor() {
    const userData = app.getPath('userData');
    this.rootDir = path.join(userData, 'cybercore-secret-vault');
    this.filesDir = path.join(this.rootDir, 'files');
    this.indexPath = path.join(this.rootDir, 'vault-index.enc');
    fs.mkdirSync(this.filesDir, { recursive: true });

    const machineSeed = `PRIME-X-CYBERCORE-VAULT|${os.hostname()}|${os.userInfo().username}|${userData}`;
    this.key = crypto.createHash('sha256').update(machineSeed).digest();
    this.data = this.loadIndex();
  }

  private encryptBuffer(plain: Buffer): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload: EncryptedBlob = {
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: enc.toString('hex')
    };
    return JSON.stringify(payload);
  }

  private decryptBuffer(rawJson: string): Buffer {
    const blob = JSON.parse(rawJson) as EncryptedBlob;
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(blob.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(blob.tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(blob.data, 'hex')), decipher.final()]);
  }

  private loadIndex(): SecretVaultIndex {
    try {
      if (!fs.existsSync(this.indexPath)) {
        return { notes: [], files: [] };
      }
      const decrypted = this.decryptBuffer(fs.readFileSync(this.indexPath, 'utf-8')).toString('utf-8');
      const parsed = JSON.parse(decrypted) as Partial<SecretVaultIndex>;
      return {
        pinHash: parsed.pinHash,
        pinSalt: parsed.pinSalt,
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        files: Array.isArray(parsed.files) ? parsed.files : []
      };
    } catch {
      return { notes: [], files: [] };
    }
  }

  private saveIndex(): void {
    const tmp = `${this.indexPath}.tmp`;
    fs.writeFileSync(tmp, this.encryptBuffer(Buffer.from(JSON.stringify(this.data), 'utf-8')), 'utf-8');
    fs.renameSync(tmp, this.indexPath);
  }

  public hasPin(): boolean {
    return Boolean(this.data.pinHash && this.data.pinSalt);
  }

  public setPin(pin: string): void {
    const trimmed = pin.trim();
    if (!trimmed) {
      this.data.pinHash = undefined;
      this.data.pinSalt = undefined;
      this.saveIndex();
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(trimmed, salt, 32).toString('hex');
    this.data.pinSalt = salt;
    this.data.pinHash = hash;
    this.saveIndex();
  }

  public verifyPin(pin: string): boolean {
    if (!this.data.pinHash || !this.data.pinSalt) return true;
    const hash = crypto.scryptSync(pin.trim(), this.data.pinSalt, 32);
    const expected = Buffer.from(this.data.pinHash, 'hex');
    return hash.length === expected.length && crypto.timingSafeEqual(hash, expected);
  }

  public getNotes(): SecretNoteEntry[] {
    return [...this.data.notes].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public upsertNote(note: { id?: string; title: string; content: string }): SecretNoteEntry[] {
    const now = Date.now();
    if (note.id) {
      const existing = this.data.notes.find((n) => n.id === note.id);
      if (existing) {
        existing.title = note.title.trim() || 'Untitled Secret Note';
        existing.content = note.content;
        existing.updatedAt = now;
        this.saveIndex();
        return this.getNotes();
      }
    }
    this.data.notes.unshift({
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: note.title.trim() || 'Untitled Secret Note',
      content: note.content,
      updatedAt: now
    });
    this.saveIndex();
    return this.getNotes();
  }

  public deleteNote(id: string): SecretNoteEntry[] {
    this.data.notes = this.data.notes.filter((n) => n.id !== id);
    this.saveIndex();
    return this.getNotes();
  }

  public getFiles(): SecretFileEntry[] {
    return [...this.data.files].sort((a, b) => b.addedAt - a.addedAt);
  }

  public importFile(sourcePath: string): SecretFileEntry[] {
    const raw = fs.readFileSync(sourcePath);
    const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const destEnc = path.join(this.filesDir, `${id}.enc`);
    fs.writeFileSync(destEnc, this.encryptBuffer(raw), 'utf-8');
    this.data.files.unshift({
      id,
      name: path.basename(sourcePath),
      size: raw.length,
      addedAt: Date.now()
    });
    this.saveIndex();
    return this.getFiles();
  }

  public exportFile(id: string, targetPath: string): boolean {
    const encPath = path.join(this.filesDir, `${id}.enc`);
    if (!fs.existsSync(encPath)) return false;
    const raw = this.decryptBuffer(fs.readFileSync(encPath, 'utf-8'));
    fs.writeFileSync(targetPath, raw);
    return true;
  }

  public deleteFile(id: string): SecretFileEntry[] {
    const encPath = path.join(this.filesDir, `${id}.enc`);
    if (fs.existsSync(encPath)) {
      fs.rmSync(encPath, { force: true });
    }
    this.data.files = this.data.files.filter((f) => f.id !== id);
    this.saveIndex();
    return this.getFiles();
  }
}
