import { safeStorage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { GithubVaultConfig, GithubVaultEntry } from '../shared/types';
import { AppStore } from './store';

export class GithubVaultService {
  private store: AppStore;

  constructor(store: AppStore) {
    this.store = store;
  }

  public getPublicConfig(): {
    connected: boolean;
    owner: string;
    repo: string;
    branch: string;
    folder: string;
  } {
    const cfg = this.store.getGithubVaultConfig();
    return {
      connected: Boolean(cfg?.owner && cfg?.repo && cfg?.encryptedToken),
      owner: cfg?.owner || '',
      repo: cfg?.repo || '',
      branch: cfg?.branch || 'main',
      folder: cfg?.folder || 'vault'
    };
  }

  public saveConfig(input: {
    owner: string;
    repo: string;
    branch?: string;
    folder?: string;
    token?: string;
  }): { connected: boolean; owner: string; repo: string; branch: string; folder: string } {
    const existing = this.store.getGithubVaultConfig();
    let encryptedToken = existing?.encryptedToken;
    const rawToken = (input.token || '').trim();
    if (rawToken) {
      if (safeStorage.isEncryptionAvailable()) {
        encryptedToken = safeStorage.encryptString(rawToken).toString('base64');
      } else {
        encryptedToken = Buffer.from(rawToken, 'utf8').toString('base64');
      }
    }

    const next: GithubVaultConfig = {
      owner: input.owner.trim(),
      repo: input.repo.trim(),
      branch: (input.branch || existing?.branch || 'main').trim() || 'main',
      folder: (input.folder || existing?.folder || 'vault').replace(/^\/+|\/+$/g, '') || 'vault',
      encryptedToken
    };
    this.store.setGithubVaultConfig(next);
    return this.getPublicConfig();
  }

  public clearConfig(): void {
    this.store.setGithubVaultConfig(undefined);
  }

  private getToken(): string {
    const cfg = this.store.getGithubVaultConfig();
    if (!cfg?.encryptedToken) {
      throw new Error('GitHub token is not configured.');
    }
    const buf = Buffer.from(cfg.encryptedToken, 'base64');
    if (safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    return buf.toString('utf8');
  }

  private requireCfg(): { owner: string; repo: string; branch: string; folder: string; token: string } {
    const cfg = this.store.getGithubVaultConfig();
    if (!cfg?.owner || !cfg?.repo || !cfg?.encryptedToken) {
      throw new Error('Connect your GitHub repository and Personal Access Token first.');
    }
    return {
      owner: cfg.owner,
      repo: cfg.repo,
      branch: cfg.branch || 'main',
      folder: (cfg.folder || 'vault').replace(/^\/+|\/+$/g, ''),
      token: this.getToken()
    };
  }

  private encodeRepoPath(p: string): string {
    return p
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  public async listEntries(subFolder = ''): Promise<GithubVaultEntry[]> {
    const { owner, repo, branch, folder, token } = this.requireCfg();
    const targetPath = [folder, subFolder.replace(/^\/+|\/+$/g, '')].filter(Boolean).join('/');
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${this.encodeRepoPath(targetPath)}?ref=${encodeURIComponent(branch)}`;

    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ChromeData-Client'
      }
    });

    if (res.status === 404) {
      return [];
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`GitHub API ${res.status}: ${txt.slice(0, 180)}`);
    }

    const data = (await res.json()) as Array<{
      name: string;
      path: string;
      size: number;
      sha: string;
      type: 'file' | 'dir';
      download_url?: string;
    }>;

    if (!Array.isArray(data)) return [];
    return data.map((item) => ({
      name: item.name,
      path: item.path,
      size: item.size || 0,
      sha: item.sha,
      type: item.type === 'dir' ? 'dir' : 'file',
      downloadUrl: item.download_url
    }));
  }

  public async uploadFileBuffer(remoteRelPath: string, contentBuf: Buffer): Promise<{ path: string }> {
    if (contentBuf.length > 25 * 1024 * 1024) {
      throw new Error(`File "${remoteRelPath}" exceeds GitHub Contents API 25 MB limit.`);
    }
    const { owner, repo, branch, folder, token } = this.requireCfg();
    const cleanRel = remoteRelPath.replace(/^\/+|\/+$/g, '');
    const fullPath = [folder, cleanRel].filter(Boolean).join('/');
    const encoded = this.encodeRepoPath(fullPath);
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}`;

    // Check existing file SHA if overwriting
    let existingSha: string | undefined;
    try {
      const headRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'ChromeData-Client'
        }
      });
      if (headRes.ok) {
        const meta = (await headRes.json()) as { sha?: string };
        existingSha = meta.sha;
      }
    } catch {
      // Proceed as create
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'ChromeData-Client'
      },
      body: JSON.stringify({
        message: `Backup ${path.posix.basename(fullPath)}`,
        content: contentBuf.toString('base64'),
        branch,
        ...(existingSha ? { sha: existingSha } : {})
      })
    });

    if (!putRes.ok) {
      const errTxt = await putRes.text();
      throw new Error(`GitHub upload failed (${putRes.status}): ${errTxt.slice(0, 180)}`);
    }

    return { path: fullPath };
  }

  public async uploadLocalFile(localFilePath: string, targetFolderPrefix = ''): Promise<{ path: string }> {
    const buf = fs.readFileSync(localFilePath);
    const rel = [targetFolderPrefix.replace(/^\/+|\/+$/g, ''), path.basename(localFilePath)]
      .filter(Boolean)
      .join('/');
    return await this.uploadFileBuffer(rel, buf);
  }

  public async uploadLocalFolder(localDirPath: string): Promise<{ uploaded: number; failed: number; folderName: string }> {
    const rootName = path.basename(path.resolve(localDirPath));
    const files: Array<{ abs: string; rel: string }> = [];

    const walk = (dir: string, relPrefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const abs = path.join(dir, entry.name);
        const rel = `${relPrefix}/${entry.name}`;
        if (entry.isDirectory()) {
          walk(abs, rel);
        } else if (entry.isFile()) {
          files.push({ abs, rel });
        }
      }
    };

    walk(localDirPath, rootName);

    let uploaded = 0;
    let failed = 0;
    for (const f of files) {
      try {
        const buf = fs.readFileSync(f.abs);
        await this.uploadFileBuffer(f.rel, buf);
        uploaded++;
      } catch {
        failed++;
      }
    }
    return { uploaded, failed, folderName: rootName };
  }

  public async downloadFileToLocal(remoteRepoPath: string, destPath: string): Promise<void> {
    const { owner, repo, branch, token } = this.requireCfg();
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${this.encodeRepoPath(remoteRepoPath)}?ref=${encodeURIComponent(branch)}`;
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ChromeData-Client'
      }
    });
    if (!res.ok) {
      throw new Error(`Download failed (${res.status})`);
    }
    const json = (await res.json()) as { content?: string; download_url?: string };
    if (json.content) {
      const cleanB64 = json.content.replace(/\s+/g, '');
      fs.writeFileSync(destPath, Buffer.from(cleanB64, 'base64'));
      return;
    }
    if (json.download_url) {
      const rawRes = await fetch(json.download_url, { headers: { Authorization: `Bearer ${token}` } });
      const arr = Buffer.from(await rawRes.arrayBuffer());
      fs.writeFileSync(destPath, arr);
    }
  }
}
