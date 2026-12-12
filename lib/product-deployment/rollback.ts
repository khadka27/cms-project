import fsp from 'fs/promises';
import path from 'path';
import type { DeploymentRuntimeConfig } from './config';
import { getNginxConfigFilename, buildNginxServerConfig } from './nginx';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export async function copyDirectoryRecursive(src: string, dest: string): Promise<void> {
  await fsp.mkdir(dest, { recursive: true });
  const entries = await fsp.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirectoryRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await fsp.copyFile(srcPath, destPath);
      await fsp.chmod(destPath, 0o644);
    }
  }
}

export async function rollbackLiveFilesAndNginx(
  cfg: DeploymentRuntimeConfig,
  slug: string,
  subdomain: string,
  previousMainHtmlFile?: string
): Promise<{ restoredFiles: boolean; restoredNginx: boolean; notes: string }> {
  const rootBase = cfg.mode === 'local' ? cfg.localLiveRoot : cfg.deploymentRoot;
  const liveDir = path.join(rootBase, slug);
  const backupDir = path.join(rootBase, `${slug}.backup`);

  let restoredFiles = false;
  let restoredNginx = false;
  const notes: string[] = [];

  try {
    await fsp.access(backupDir);
    const failedDir = `${liveDir}.failed-${Date.now()}`;
    await fsp.rename(liveDir, failedDir).catch(() => {});
    await fsp.rename(backupDir, liveDir);
    await fsp.rm(failedDir, { recursive: true, force: true }).catch(() => {});
    restoredFiles = true;
    notes.push(`Restored previous live files from ${backupDir}`);
  } catch {
    notes.push('No previous live backup directory found to restore.');
  }

  const confName = getNginxConfigFilename(slug);
  if (cfg.mode === 'local') {
    const confPath = path.join(cfg.localNginxRoot, confName);
    const bakPath = `${confPath}.bak`;
    try {
      await fsp.access(bakPath);
      await fsp.copyFile(bakPath, confPath);
      restoredNginx = true;
      notes.push('Restored previous local Nginx configuration.');
    } catch {
      if (restoredFiles && previousMainHtmlFile) {
        const rebuilt = buildNginxServerConfig({
          slug,
          subdomain,
          documentRoot: liveDir,
          mainHtmlFile: previousMainHtmlFile,
        });
        await fsp.writeFile(confPath, rebuilt, { mode: 0o644 });
        restoredNginx = true;
        notes.push('Regenerated Nginx config for previous version.');
      }
    }
  } else {
    const backupConf = path.join(cfg.storageRoot, 'nginx-backups', `${confName}.bak`);
    const helperPath = process.env.PRODUCT_DEPLOY_HELPER || '/usr/local/bin/nr-product-deploy-helper';
    try {
      await fsp.access(backupConf);
      await execFileAsync('sudo', ['-n', helperPath, 'install-nginx', slug, backupConf], { timeout: 30000 });
      await execFileAsync('sudo', ['-n', helperPath, 'test-nginx'], { timeout: 15000 });
      await execFileAsync('sudo', ['-n', helperPath, 'reload-nginx'], { timeout: 20000 });
      restoredNginx = true;
      notes.push('Restored and reloaded previous Nginx server configuration.');
    } catch {
      notes.push('Could not restore Nginx backup automatically.');
    }
  }

  return {
    restoredFiles,
    restoredNginx,
    notes: notes.join(' '),
  };
}
