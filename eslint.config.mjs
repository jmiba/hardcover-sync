import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  globalIgnores([
    '.agents/', '.codegraph/', '.codex/', '.dev-vault/', 'dist/', 'lat.md/.cache/',
    'scripts/', 'esbuild.config.mjs', 'main.js'
  ]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.mjs', 'src/settings.test.mjs', 'src/sync-performance.test.mjs'] }
      }
    }
  },
  {
    files: ['src/reading-modal.ts'],
    rules: {
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: true }]
    }
  }
]);
