import { mkdir, writeFile, copyFile, lstat, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
export const DEV_VAULT = join(root, '.dev-vault');
const marker = join(DEV_VAULT, '.hardcover-sync-dev-vault');
async function exists(path) { try { await access(path); return true; } catch { return false; } }
async function noSymlink(path) {
  try { if ((await lstat(path)).isSymbolicLink()) throw new Error(`Refusing a symlink in the dev vault: ${path}`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
async function seed(path, content) {
  await noSymlink(path);
  try { await writeFile(path, content, { flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
}

// @lat: [[development#Isolated vault]]
export async function setupDevVault() {
  await noSymlink(DEV_VAULT);
  if (await exists(DEV_VAULT) && !(await exists(marker))) throw new Error('The dev vault already exists without its ownership marker. Refusing to modify it.');
  for (const filename of ['main.js', 'manifest.json', 'styles.css']) {
    if (!(await exists(join(root, filename)))) throw new Error('Run npm run dev:vault to build the plugin before installing it.');
  }
  await mkdir(DEV_VAULT, { recursive: true });
  await seed(marker, 'hardcover-sync isolated development vault\n');
  for (const directory of ['.obsidian', '.obsidian/plugins', '.obsidian/plugins/hardcover-sync', 'Books']) {
    const path = join(DEV_VAULT, directory); await noSymlink(path); await mkdir(path, { recursive: true });
  }
  const pluginPath = join(DEV_VAULT, '.obsidian/plugins/hardcover-sync');
  for (const filename of ['main.js', 'manifest.json', 'styles.css']) {
    const target = join(pluginPath, filename); await noSymlink(target); await copyFile(join(root, filename), target);
  }
  await seed(join(DEV_VAULT, '.obsidian/community-plugins.json'), '["hardcover-sync"]\n');
  await seed(join(DEV_VAULT, '.obsidian/app.json'), JSON.stringify({ livePreview: true }, null, 2) + '\n');
  await seed(join(pluginPath, 'data.json'), JSON.stringify({ settings: { polling: false, folder: 'Books' } }, null, 2) + '\n');
  await seed(join(DEV_VAULT, 'Start here.md'), `# Hardcover Sync development vault

This isolated vault is for live integration testing. No personal vaults or credentials are copied. Unit tests use separate synthetic records.

1. Enable community plugins if Obsidian asks, then enable **Hardcover Sync**.
2. Open Hardcover Sync settings and connect your Hardcover account.
3. Run **Hardcover Sync: Preview reading note changes** from the command palette. Preview does not write notes.
4. Run **Hardcover Sync: Sync reading records now** to import into this test vault.
5. Add a personal paragraph to a book note, sync again, and verify it is preserved.
6. Repeat sync without remote changes: expect zero new notes and zero property updates.

Only use accounts and records suitable for testing. This vault does not have an offline demo mode and is not intended for long-term notes.

Rebuild with npm run build; reload the plugin by disabling and enabling it. npm run dev watches source changes and copies new builds here. Re-running setup preserves existing notes and settings.
`);
  console.log(`Development vault ready: ${DEV_VAULT}`);
  if (process.argv.includes('--open')) {
    const uri = `obsidian://open?path=${encodeURIComponent(join(DEV_VAULT, 'Start here.md'))}`;
    const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
    const args = process.platform === 'darwin' ? ['-a', 'Obsidian', uri] : [uri];
    const result = spawnSync(command, args, { stdio: 'inherit' });
    if (result.error || result.status !== 0) throw new Error('Could not open Obsidian. Open .dev-vault as a folder from Obsidian.');
  }
}

await setupDevVault();
