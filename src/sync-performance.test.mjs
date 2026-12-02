import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: ['src/main.ts'], bundle: true, platform: 'node', format: 'cjs',
  external: ['obsidian'], write: false }).outputFiles[0].text;

function host({ failCreate = false } = {}) {
  const files = new Map(), folders = new Map(), modals = [];
  let writes = 0, saves = 0, requests = 0, saved;
  const failures = { catalog: false, save: false };
  class TFile {
    extension = 'md';
    constructor(path) { this.path = path; }
  }
  function add(path, text) { files.set(path, { file: new TFile(path), text }); }
  add('Personal.md', 'Personal prose');
  add('Excluded/Skip.md', 'Excluded prose');
  add('Templates/Book.md', '## My notes\n');
  class Element {
    createEl() { return new Element(); }
    addEventListener() {}
    empty() {}
  }
  class Modal {
    contentEl = new Element();
    setTitle() {}
    open() { modals.push(this); this.onOpen(); }
  }
  const app = { secretStorage: { getSecret: () => 'private-token' }, vault: {
    getMarkdownFiles: () => [...files.values()].map(entry => entry.file),
    getAbstractFileByPath: path => files.get(path)?.file ?? folders.get(path),
    getFileByPath: path => files.get(path)?.file,
    read: async file => files.get(file.path).text,
    createFolder: async path => { folders.set(path, { path }); },
    create: async (path, text) => {
      if (failCreate && path.includes('(21)')) throw new Error('Failed to write private book');
      assert.equal(files.has(path), false);
      writes++; add(path, text); return files.get(path).file;
    },
    process: async (file, change) => { files.get(file.path).text = change(files.get(file.path).text); writes++; }
  } };
  const rows = [20, 21].map((id, i) => ({ id: i + 1, book_id: id, status_id: 3, rating: null, starred: false,
    first_started_reading_date: null, last_read_date: null, user_book_reads: [] }));
  const catalogs = rows.map(row => ({ id: row.book_id, title: 'Private book', slug: `private-${row.book_id}`, contributions: [] }));
  const module = { exports: {} };
  vm.runInNewContext(code, { module, performance, structuredClone, URL, console,
    window: { setTimeout: resolve => { resolve(); return 0; }, clearTimeout() {} },
    require: name => {
      if (name !== 'obsidian') return require(name);
      return { Plugin: class {
        manifest = { version: 'test' };
        constructor(app) { this.app = app; }
        async saveData(data) {
          if (failures.save) throw new Error('Save failed');
          saves++; saved = structuredClone(data);
        }
      }, Modal, TFile, Notice: class {}, PluginSettingTab: class {}, FuzzySuggestModal: class {},
      Platform: { isMobile: false },
      getFrontMatterInfo: text => {
        const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
        return match ? { exists: true, frontmatter: match[1], contentStart: match[0].length } : { exists: false };
      },
      parseYaml: JSON.parse, stringifyYaml: value => JSON.stringify(value) + '\n',
      requestUrl: async request => {
        requests++;
        const { query, variables } = JSON.parse(request.body);
        if (failures.catalog && query.startsWith('query Catalog')) throw new Error('Catalog request interrupted');
        const data = query.startsWith('query Viewer') ? { me: [{ id: 7 }] }
          : query.startsWith('query Library') ? { user_books: variables.after ? [] : rows }
            : { books: catalogs.filter(book => variables.ids.includes(book.id)) };
        return { status: 200, json: { data } };
      } };
    }
  });
  const plugin = new module.exports.default(app);
  plugin.state.settings.authMethod = 'token';
  plugin.state.settings.excludedFolders = ['Excluded'];
  plugin.state.settings.templatePath = 'Templates/Book.md';
  plugin.status = { setText() {} };
  return { plugin, files, modals, failures, catalogs, rows, saved: () => saved, counts: () => ({ writes, saves, requests }) };
}

// @lat: [[lat.md/development#Development#Validation#Sync performance integration tests]]
test('real sync path measures a read-only preview, initial apply and unchanged repeat separately', async () => {
  const h = host();
  await h.plugin.sync(true, false, true);
  let report = h.plugin.performanceReports.at(-1);
  assert.equal(report.outcome, 'success');
  assert.equal(report.context.mode, 'preview');
  assert.equal(report.counts.plannedCreates, 2);
  assert.equal(report.counts.created, 0);
  assert.equal(report.counts.notesScanned, 1);
  assert.equal(report.counts.notesSkipped, 2);
  assert.equal(report.stages.apply.durationMs, 0);
  assert.equal(h.counts().writes, 0);
  assert.equal(h.counts().saves, 0);
  assert.equal(h.plugin.state.userId, null);
  assert.equal(h.plugin.state.catalogCache, undefined);
  assert.equal(h.modals.length, 1);
  await h.plugin.sync(false);
  report = h.plugin.performanceReports.at(-1);
  assert.equal(report.counts.created, 2);
  assert.equal(report.counts.dashboardWrites, 1);
  assert.equal(report.context.boundBeforeRun, false);
  const writes = h.counts().writes;
  await h.plugin.sync(false);
  report = h.plugin.performanceReports.at(-1);
  assert.equal(report.context.boundBeforeRun, true);
  assert.equal(report.counts.unchanged, 2);
  assert.equal(report.counts.created + report.counts.updated + report.counts.dashboardWrites, 0);
  assert.equal(h.counts().writes, writes);
  assert.equal(h.counts().requests, 11);
  assert.equal(report.counts.catalogHits, 2);
  assert.equal(report.counts.catalogMisses, 0);
  assert.equal(report.stages.catalog.requests, 0);
  assert.equal(h.files.get('Personal.md').text, 'Personal prose');
  assert.doesNotMatch(JSON.stringify(h.plugin.performanceReports), /private-token|Private book|Personal.md/);
});

test('failed apply records completed writes, busy calls add no report, and history is bounded', async () => {
  const h = host({ failCreate: true });
  h.plugin.busy = true;
  await h.plugin.sync(true);
  assert.equal(h.plugin.performanceReports.length, 0);
  h.plugin.busy = false;
  await h.plugin.sync(false);
  const report = h.plugin.performanceReports.at(-1);
  assert.equal(report.outcome, 'failed');
  assert.equal(report.failedStage, 'apply');
  assert.equal(report.counts.created, 1);
  assert.equal(report.counts.plannedCreates, 2);
  assert.equal(h.plugin.state.catalogCache, undefined);
  for (let i = 0; i < 10; i++) await h.plugin.sync(true, true);
  assert.equal(h.plugin.performanceReports.length, 10);
  assert.equal(h.plugin.performanceReports.every(run => run.outcome === 'success'), true);
});

// @lat: [[lat.md/development#Development#Validation#Catalog cache integration tests]]
test('cache persists across instances; preview and failed refresh preserve it; refresh applies catalog corrections', async () => {
  const h = host();
  await h.plugin.sync(false);
  const saved = h.saved();
  assert.equal(Object.keys(saved.catalogCache.entries).length, 2);
  // Simulate plugin restart by loading serialized state into a fresh host.
  const restarted = host();
  restarted.plugin.state = JSON.parse(JSON.stringify(saved));
  await restarted.plugin.sync(true);
  assert.equal(restarted.plugin.performanceReports.at(-1).stages.catalog.requests, 0);
  assert.equal(restarted.counts().saves, 0);
  h.catalogs[0].title = 'Corrected catalog title';
  const previous = JSON.stringify(h.plugin.state.catalogCache);
  await h.plugin.sync(true, false, false, true);
  assert.equal(JSON.stringify(h.plugin.state.catalogCache), previous);
  assert.equal(h.plugin.performanceReports.at(-1).counts.catalogMisses, 2);
  h.failures.catalog = true;
  await h.plugin.sync(false, false, false, true);
  assert.equal(h.plugin.performanceReports.at(-1).outcome, 'failed');
  assert.equal(JSON.stringify(h.plugin.state.catalogCache), previous);
  h.failures.catalog = false;
  await h.plugin.sync(false, false, false, true);
  assert.equal(h.plugin.performanceReports.at(-1).counts.updated, 1);
  assert.equal(h.plugin.state.catalogCache.entries['20'].book.title, 'Corrected catalog title');
  assert.match(h.files.get('Books/Private book (20).md').text, /Corrected catalog title/);
  const refreshed = JSON.stringify(h.plugin.state.catalogCache);
  h.rows.pop();
  h.failures.save = true;
  await h.plugin.sync(false);
  assert.equal(h.plugin.performanceReports.at(-1).outcome, 'failed');
  assert.equal(JSON.stringify(h.plugin.state.catalogCache), refreshed);
  h.failures.save = false;
  await h.plugin.sync(false);
  assert.equal(Object.keys(h.plugin.state.catalogCache.entries).length, 1);
  assert.equal(h.files.has('Books/Private book (21).md'), true);
});
