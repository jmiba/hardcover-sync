import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: ['src/main.ts'], bundle: true, platform: 'node', format: 'cjs',
  external: ['obsidian'], write: false }).outputFiles[0].text;

function host({ failCreate = false } = {}) {
  const files = new Map(), folders = new Map(), modals = [], buttons = [], notices = [];
  let writes = 0, saves = 0, requests = 0, saved;
  const failures = { catalog: false, save: false };
  const hooks = {};
  class TFile {
    extension = 'md';
    constructor(path) { this.path = path; }
  }
  function add(path, text) { files.set(path, { file: new TFile(path), text }); }
  add('Personal.md', 'Personal prose');
  add('Excluded/Skip.md', 'Excluded prose');
  add('Templates/Book.md', '## My notes\n');
  class Element {
    constructor(tag = 'div', options = {}) {
      this.tag = tag; this.text = options.text ?? ''; this.children = []; this.listeners = {}; this.open = false;
    }
    createEl(tag, options) { const child = new Element(tag, options); this.children.push(child); return child; }
    createDiv(options) { return this.createEl('div', options); }
    setText(text) { this.text = text; }
    addEventListener(event, callback) { this.listeners[event] = callback; }
    empty() { this.children = []; this.text = ''; }
    nodes(tag) { return [this, ...this.children.flatMap(child => child.nodes())].filter(node => !tag || node.tag === tag); }
  }
  class Modal {
    contentEl = new Element();
    setTitle(title) { this.title = title; }
    open() { modals.push(this); this.onOpen(); }
    close() { this.onClose(); }
  }
  class Control {
    setButtonText(text) { this.label = text; return this; }
    setValue() { return this; }
    setCta() { return this; }
    setDisabled() { return this; }
    onChange() { return this; }
    onClick(click) { this.click = click; return this; }
  }
  class Setting {
    setName() { return this; }
    addToggle(configure) { configure(new Control()); return this; }
    addButton(configure) { const control = new Control(); buttons.push(control); configure(control); return this; }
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
    process: async (file, change) => {
      hooks.beforeProcess?.();
      files.get(file.path).text = change(files.get(file.path).text); writes++;
    }
  } };
  const rows = [20, 21].map((id, i) => ({ id: i + 1, book_id: id, edition_id: null, edition: null, status_id: 3, rating: null, starred: false,
    first_started_reading_date: null, last_read_date: null, user_book_reads: [] }));
  const catalogs = rows.map(row => ({ id: row.book_id, title: 'Private book', slug: `private-${row.book_id}`, contributions: [] }));
  const module = { exports: {} };
  vm.runInNewContext(code, { module, performance, structuredClone, URL, console, crypto, TextEncoder,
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
      }, Modal, TFile, Setting, Notice: class { constructor(message) { notices.push(message); } }, PluginSettingTab: class {}, FuzzySuggestModal: class {},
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
        if (query.startsWith('query ReviewTarget')) return { status: 200, json: { data: { user_books: [{
          id: 100, user_id: 7, book_id: 20, has_review: false, review_markdown: null, review_raw: null, review: null,
          review_has_spoilers: false, privacy_setting_id: 1, book: { title: 'Private book', slug: 'private-20' }
        }] } } };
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
  return { plugin, files, modals, buttons, notices, failures, hooks, catalogs, rows, add, saved: () => saved, counts: () => ({ writes, saves, requests }) };
}

// @lat: [[lat.md/development#Development#Validation#Sync preview tests]]
test('preview totals cover the complete plan; samples expand to every change and conflict without writes', async () => {
  const h = host();
  await h.plugin.sync(false);
  assert.ok(!h.files.get('Books/Private book (20).md').text.includes('hardcover_starred'));
  h.rows[0].rating = 4;
  for (let id = 30; id < 42; id++) {
    h.rows.push({ ...h.rows[1], id: id - 27, book_id: id });
    h.catalogs.push({ ...h.catalogs[0], id, title: `Book ${id}`, slug: `book-${id}` });
    if (id >= 36) {
      for (const suffix of ['a', 'b']) h.add(`Moved/${id}-${suffix}.md`, `---\n{"hardcover_id":${id}}\n---\nKeep this note`);
    }
  }
  h.add('Broken.md', '---\ninvalid YAML for the synthetic parser\n---\nPersonal text');
  const state = JSON.stringify(h.plugin.state), files = JSON.stringify([...h.files]), before = h.counts();
  await h.plugin.sync(true);
  const modal = h.modals.at(-1), root = modal.contentEl;
  assert.equal(modal.title, 'Sync preview');
  assert.deepEqual(root.nodes('dt').map((node, index) => [node.text, root.nodes('dd')[index].text]),
    [['Creates', '6'], ['Updates', '1'], ['Unchanged', '1'], ['Conflicts', '6']]);
  assert.ok(root.nodes('p').some(node => node.text === 'New book folder: Books'));
  assert.ok(root.nodes('p').some(node => node.text.includes('hardcover_id, hardcover_url')));
  assert.equal(root.nodes('li').filter(node => node.text.includes('Multiple notes have this book ID or URL.')).length, 5);
  assert.equal(root.nodes('li').filter(node => /^(create|update):/.test(node.text)).length, 5);
  for (const details of root.nodes('details')) {
    assert.match(details.children[0].text, /^Show remaining/);
    details.open = true; details.listeners.toggle();
    const count = root.nodes('li').length;
    details.open = false; details.listeners.toggle();
    details.open = true; details.listeners.toggle();
    assert.equal(root.nodes('li').length, count);
  }
  const lines = root.nodes('li').map(node => node.text);
  for (let id = 36; id < 42; id++) assert.ok(lines.includes(`Books/Book ${id} (${id}).md — Multiple notes have this book ID or URL.`));
  assert.equal(lines.filter(line => /^(create|update):/.test(line)).length, 7);
  assert.ok(lines.includes('Skipped invalid YAML: Broken.md'));
  assert.ok(root.nodes('p').some(node => node.text === 'Refresh reading lists: Books/Reading lists.md'));
  assert.equal(h.counts().writes, before.writes);
  assert.equal(h.counts().saves, before.saves);
  assert.equal(JSON.stringify(h.plugin.state), state);
  assert.equal(JSON.stringify([...h.files]), files);
  await h.plugin.sync(false);
  const applied = h.plugin.performanceReports.at(-1);
  assert.equal(applied.counts.created, 6);
  assert.equal(applied.counts.updated, 1);
  assert.equal(applied.counts.conflicts, 6);
  modal.close();
  assert.equal(root.children.length, 0);
});

test('preview handles empty and unchanged libraries without samples and keeps reading-list work visible', async () => {
  for (const empty of [true, false]) {
    const h = host();
    if (empty) h.rows.length = 0;
    else await h.plugin.sync(false);
    const before = h.counts();
    await h.plugin.sync(true);
    const root = h.modals.at(-1).contentEl;
    assert.deepEqual(root.nodes('dd').map(node => node.text), ['0', '0', empty ? '0' : '2', '0']);
    assert.equal(root.nodes('details').length, 0);
    assert.ok(root.nodes('p').some(node => node.text === 'No creates or metadata updates planned.'));
    assert.ok(root.nodes('p').some(node => node.text.startsWith('Refresh reading lists:')));
    assert.equal(h.counts().writes, before.writes);
    assert.equal(h.counts().saves, before.saves);
  }
});

test('preview retains review conflicts separately from metadata totals and preserves local writing', async () => {
  const h = host();
  h.plugin.config.reviewImport = true;
  for (const row of h.rows) { row.has_review = true; row.review_markdown = 'Original review'; }
  await h.plugin.sync(false);
  const entry = h.files.get('Books/Private book (20).md');
  entry.text = entry.text.replace('Original review', 'My local edit');
  h.rows[0].review_markdown = 'Remote edit';
  const before = h.counts(), state = JSON.stringify(h.plugin.state), text = entry.text;
  await h.plugin.sync(true);
  const root = h.modals.at(-1).contentEl;
  assert.deepEqual(root.nodes('dd').map(node => node.text), ['0', '0', '2', '0']);
  assert.ok(root.nodes('h3').some(node => node.text === 'Review changes and issues (1)'));
  assert.ok(root.nodes('li').some(node => node.text.startsWith('Books/Private book (20).md:')));
  assert.ok(root.nodes('p').some(node => node.text.includes('separate from the metadata totals')));
  assert.equal(entry.text, text);
  assert.equal(JSON.stringify(h.plugin.state), state);
  assert.equal(h.counts().writes, before.writes);
  assert.equal(h.counts().saves, before.saves);
});

// @lat: [[lat.md/development#Development#Validation#Review heading integration tests]]
test('real sync uses a custom heading for built-in notes and preserves legacy headings in custom templates', async () => {
  for (const customTemplate of [false, true]) {
    const h = host();
    h.plugin.config.reviewHeading = 'Meine Rezension';
    h.plugin.config.reviewImport = true;
    for (const row of h.rows) { row.has_review = true; row.review_markdown = 'Imported review'; }
    if (customTemplate) h.files.get('Templates/Book.md').text = '## Review\n\n## My notes\nPrivate notes\n';
    else h.plugin.config.templatePath = '';
    await h.plugin.sync(false);
    assert.equal(h.plugin.performanceReports.at(-1).outcome, 'success');
    assert.equal(h.plugin.performanceReports.at(-1).counts.reviewsImported, 2);
    const body = h.files.get('Books/Private book (20).md').text;
    assert.ok(body.includes(`## ${customTemplate ? 'Review' : 'Meine Rezension'}\n\nImported review\n\n## My notes`));
    if (customTemplate) assert.ok(!body.includes('## Meine Rezension'));
    assert.equal(h.saved().settings.reviewHeading, 'Meine Rezension');
    await h.plugin.sync(false);
    assert.equal(h.plugin.performanceReports.at(-1).counts.reviewsImported, 0);
    assert.equal(h.files.get('Books/Private book (20).md').text, body);
  }
});

test('publishing preview is cancelled when the review heading setting changes, even for a compatible legacy section', async () => {
  const h = host();
  h.plugin.config.templatePath = '';
  await h.plugin.sync(false);
  h.plugin.config.reviewPublishing = true;
  h.plugin.config.reviewHeading = 'Meine Rezension';
  const path = 'Books/Private book (20).md', entry = h.files.get(path);
  entry.text = entry.text.replace('## My review\n', '## My review\nOutgoing review\n');
  await h.plugin.previewReview({ file: entry.file, getViewData: () => entry.text });
  const publish = h.buttons.find(button => button.label === 'Publish review');
  assert.ok(publish);
  const requests = h.counts().requests;
  h.plugin.config.reviewHeading = 'Andere Rezension';
  await publish.click();
  assert.equal(h.counts().requests, requests);
  assert.ok(h.notices.some(message => /review settings.*changed/.test(message)));
});

test('changing the review heading before a review write preserves note text and import baselines', async () => {
  const h = host();
  h.plugin.config.templatePath = '';
  h.plugin.config.reviewHeading = 'Meine Rezension';
  h.plugin.config.reviewImport = true;
  for (const row of h.rows) { row.has_review = true; row.review_markdown = 'Original review'; }
  await h.plugin.sync(false);
  const body = h.files.get('Books/Private book (20).md').text;
  const baselines = JSON.stringify(h.plugin.state.reviewBaselines);
  for (const row of h.rows) row.review_markdown = 'Changed remotely';
  h.hooks.beforeProcess = () => { h.plugin.config.reviewHeading = 'Andere Rezension'; };
  await h.plugin.sync(false);
  assert.equal(h.plugin.performanceReports.at(-1).counts.reviewsImported, 0);
  assert.equal(h.files.get('Books/Private book (20).md').text, body);
  assert.equal(JSON.stringify(h.plugin.state.reviewBaselines), baselines);
});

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

// @lat: [[lat.md/development#Development#Validation#Selected edition integration tests]]
test('edition changes update managed metadata in the same note through preview, warm sync and clearing the selection', async () => {
  const h = host();
  h.plugin.config.reviewImport = true;
  h.plugin.config.metadataLayout.hardcover_title = { placement: 'both' };
  for (const row of h.rows) { row.has_review = true; row.review_markdown = 'Imported review'; }
  h.files.get('Templates/Book.md').text = '# My heading\n\n## My review\n\n## My notes\nPersonal text\n';
  h.catalogs[0].pages = 400;
  h.catalogs[0].cached_image = { url: 'https://images.example.test/book.jpg' };
  await h.plugin.sync(false);
  const path = 'Books/Private book (20).md', original = h.files.get(path).text;
  const size = h.files.size, writes = h.counts().writes;
  const previousCache = JSON.stringify(h.plugin.state.catalogCache);
  const previousBaselines = JSON.stringify(h.plugin.state.reviewBaselines);
  h.rows[0].edition_id = 200;
  h.rows[0].edition = { id: 200, book_id: 20, title: 'Selected edition', subtitle: null, pages: 320,
    release_date: '2022-03-04', release_year: 2022,
    cached_image: { url: 'https://images.example.test/edition.jpg' }, contributions: [] };
  await h.plugin.sync(true);
  assert.equal(h.files.get(path).text, original);
  assert.equal(h.counts().writes, writes);
  assert.equal(JSON.stringify(h.plugin.state.catalogCache), previousCache);
  assert.equal(h.plugin.performanceReports.at(-1).counts.plannedUpdates, 1);
  await h.plugin.sync(false);
  const report = h.plugin.performanceReports.at(-1);
  assert.equal(report.outcome, 'success');
  assert.equal(report.counts.updated, 1);
  assert.equal(report.counts.created, 0);
  assert.equal(report.stages.catalog.requests, 0);
  assert.equal(h.files.size, size);
  const updated = h.files.get(path).text;
  assert.match(updated, /"hardcover_title":"Selected edition"/);
  assert.match(updated, /"hardcover_pages":320/);
  assert.match(updated, /https:\/\/images.example.test\/edition.jpg/);
  assert.match(updated, /# My heading/);
  assert.match(updated, /## My review\n\nImported review\n\n## My notes\nPersonal text/);
  assert.equal(h.plugin.state.catalogCache.entries['20'].book.catalog.pages, 400);
  assert.equal(JSON.stringify(h.plugin.state.reviewBaselines), previousBaselines);
  const repeatWrites = h.counts().writes;
  await h.plugin.sync(false);
  assert.equal(h.plugin.performanceReports.at(-1).counts.unchanged, 2);
  assert.equal(h.counts().writes, repeatWrites);
  h.rows[0].edition_id = null;
  h.rows[0].edition = null;
  await h.plugin.sync(false);
  assert.equal(h.files.size, size);
  assert.equal(h.files.get(path).text, original);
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
