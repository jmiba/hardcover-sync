import * as esbuild from 'esbuild';
import { copyFile, mkdir, access } from 'node:fs/promises';

const watch = process.argv.includes('--watch');
const ctx = await esbuild.context({
  entryPoints: ['src/main.ts'], bundle: true, external: ['obsidian', '@codemirror/state', '@codemirror/view'],
  platform: 'browser', format: 'cjs', target: 'es2022', outfile: 'main.js',
  sourcemap: watch ? 'inline' : false,
  plugins: [{ name: 'dev-vault-install', setup(build) {
    build.onEnd(async result => {
      if (result.errors.length) return;
      try { await access('.dev-vault/.hardcover-sync-dev-vault'); } catch { return; }
      const destination = '.dev-vault/.obsidian/plugins/hardcover-sync';
      await mkdir(destination, { recursive: true });
      for (const file of ['main.js', 'manifest.json', 'styles.css']) await copyFile(file, `${destination}/${file}`);
      console.log('Installed build in .dev-vault (reload the plugin in Obsidian).');
    });
  }}]
});
if (watch) { await ctx.watch(); console.log('Watching Hardcover Sync…'); }
else { await ctx.rebuild(); await ctx.dispose(); }
