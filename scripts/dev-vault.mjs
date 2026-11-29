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
  await seed(join(pluginPath, 'data.json'), JSON.stringify({ settings: { demo: true, polling: false, folder: 'Books', nextcloudEnabled: false, goodreadsQueue: false } }, null, 2) + '\n');
  await seed(join(DEV_VAULT, 'Start here.md'), `# Hardcover Sync development vault

This isolated vault uses synthetic books. No personal vaults or credentials are copied.

1. Enable community plugins if Obsidian asks, then enable **Hardcover Sync**.
2. Run **Hardcover Sync: Preview reading note changes** from the command palette.
3. Run **Hardcover Sync: Sync reading records now**.
4. Open **Books/Existing demo book.md**. It should become read, rated 4.5, and starred. The personal paragraph must remain.
5. Two missing book notes and **Books/Reading lists.md** should appear.
6. Sync again: expect zero new notes and zero property updates.

The demo represents both physical and digital books. Hardcover integrates their reading records. KOReader and Nextcloud are optional input branches.

Live testing: disable **Offline demo** in this vault's plugin settings and configure your own secrets locally. Live API access and device integration still require verification. Do not use this vault for long-term notes.

Rebuild with npm run build; reload the plugin by disabling and enabling it. npm run dev watches source changes and copies new builds here. Re-running setup preserves existing notes and settings.
`);
  await seed(join(DEV_VAULT, 'Books/Existing demo book.md'), `---
hardcover_id: 900000001
hardcover_status: currently-reading
hardcover_rating: null
hardcover_starred: false
format: physical
personal_tag: keep-me
---

# The Lantern Library (demo)

## My notes

This personal paragraph must survive every sync.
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
