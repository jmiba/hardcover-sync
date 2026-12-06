import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const code = buildSync({ entryPoints: ['src/main.ts'], bundle: true, platform: 'node', format: 'cjs',
  external: ['obsidian'], write: false }).outputFiles[0].text;

function host({ failCreate = false } = {}) {
  const files = new Map(), folders = new Map(), modals = [], buttons = [], notices = [], mutations = [];
  let writes = 0, saves = 0, requests = 0, saved;
  const failures = { catalog: false, save: false, mutation: false, lostMutation: false };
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
    isOpen = false;
    closes = 0;
    setTitle(title) { this.title = title; }
    open() { this.isOpen = true; modals.push(this); this.onOpen(); }
    close() { if (this.isOpen) { this.isOpen = false; this.closes++; this.onClose(); } }
  }
  class Control {
    setButtonText(text) { this.label = text; return this; }
    setValue() { return this; }
    setCta() { return this; }
    setDisabled(value) { this.disabled = value; return this; }
    onChange() { return this; }
    onClick(click) { this.click = click; return this; }
  }
  class Setting {
    setDesc() { return this; }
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
  const withSessions = row => ({ ...row, open_reads: row.user_book_reads.filter(read => read.started_at && !read.finished_at)
    .sort((a, b) => b.id - a.id).slice(0, 2), user_book_reads: [...row.user_book_reads].sort((a, b) => b.id - a.id).slice(0, 1) });
  const module = { exports: {} };
  vm.runInNewContext(code, { module, performance, structuredClone, URL, console, crypto, TextEncoder,
    window: { setTimeout: (resolve, ms) => { if (ms === 15000) return setTimeout(resolve, ms); resolve(); return 0; }, clearTimeout },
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
        if (query.startsWith('query ReadingTarget')) {
          hooks.beforeReadingTarget?.();
          return { status: 200, json: { data: { user_books: rows.filter(row => row.book_id === variables.book)
            .map(row => ({ ...(query.includes('open_reads:') ? withSessions(row) : row), user_id: 7 })) } } };
        }
        if (query.startsWith('mutation UpdateReadingSession')) {
          mutations.push(variables);
          hooks.beforeMutation?.();
          if (failures.mutation) throw new Error('Connection lost before confirmation');
          const row = rows.find(row => row.user_book_reads.some(read => read.id === variables.id));
          const session = row.user_book_reads.find(read => read.id === variables.id);
          Object.assign(session, variables.object);
          if (session.finished_at) row.status_id = 3;
          if (failures.lostMutation) throw new Error('Response lost after write');
          return { status: 200, json: { data: { update_user_book_read: { id: session.id, error: null, user_book_read: { ...session } } } } };
        }
        if (query.startsWith('mutation UpdateReading')) {
          mutations.push(variables);
          hooks.beforeMutation?.();
          if (failures.mutation) throw new Error('Connection lost before confirmation');
          const row = rows.find(row => row.id === variables.id);
          Object.assign(row, variables.object);
          if (failures.lostMutation) throw new Error('Response lost after write');
          return { status: 200, json: { data: { update_user_book: { id: row.id, error: null, user_book: { ...row, user_id: 7 } } } } };
        }
        if (failures.catalog && query.startsWith('query Catalog')) throw new Error('Catalog request interrupted');
        if (query.startsWith('query ReviewTarget')) return { status: 200, json: { data: { user_books: [{
          id: 100, user_id: 7, book_id: 20, has_review: false, review_markdown: null, review_raw: null, review: null,
          review_has_spoilers: false, privacy_setting_id: 1, book: { title: 'Private book', slug: 'private-20' }
        }] } } };
        const data = query.startsWith('query Viewer') ? { me: [{ id: 7 }] }
          : query.startsWith('query Library') ? { user_books: variables.after ? [] : query.includes('open_reads:') ? rows.map(withSessions) : rows }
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
  return { plugin, files, modals, buttons, notices, failures, hooks, catalogs, rows, mutations, add, saved: () => saved, counts: () => ({ writes, saves, requests }) };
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
  assert.ok(root.nodes('p').some(node => node.text.includes('separate from the book totals')));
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

function editProperties(h, changes, path = 'Books/Private book (20).md') {
  const entry = h.files.get(path);
  const match = /^---\n([\s\S]*?)\n---\n/.exec(entry.text);
  const properties = JSON.parse(match[1]);
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete properties[key]; else properties[key] = value;
  }
  entry.text = entry.text.replace(match[0], `---\n${JSON.stringify(properties)}\n---\n`);
}
function properties(h) { return JSON.parse(/^---\n([\s\S]*?)\n---\n/.exec(h.files.get('Books/Private book (20).md').text)[1]); }

// @lat: [[lat.md/development#Development#Validation#Bidirectional integration tests]]
test('opted-in fields sync both ways, preview is read-only, and repeats do not upload again', async () => {
  const h = host();
  assert.equal(h.plugin.config.readingWriteback.rating, false);
  assert.equal(h.plugin.config.readingWriteback.status, false);
  h.plugin.setReadingWriteback('rating', true);
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_rating: 4.5, hardcover_status: 'currently-reading' });
  const state = JSON.stringify(h.plugin.state), files = JSON.stringify([...h.files]), before = h.counts();
  await h.plugin.sync(true);
  assert.equal(JSON.stringify(h.plugin.state), state);
  assert.equal(JSON.stringify([...h.files]), files);
  assert.equal(h.counts().writes, before.writes);
  assert.equal(h.counts().saves, before.saves);
  assert.equal(h.mutations.length, 0);
  assert.ok(h.modals.at(-1).contentEl.nodes('li').some(node => node.text.includes('rating — upload')));
  await h.plugin.sync(false, true);
  assert.deepEqual(h.mutations.map(m => JSON.parse(JSON.stringify(m.object))), [{ rating: 4.5, status_id: 2 }]);
  assert.equal(properties(h).hardcover_rating, 4.5);
  assert.ok(h.files.get('Books/Reading lists.md').text.includes('4.5/5'), JSON.stringify({ notices: h.notices, modals:h.modals.map(m => m.contentEl.nodes('li').map(n=>n.text)), state: h.plugin.state, report: h.plugin.performanceReports.at(-1) }));
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  h.rows[0].rating = 3;
  h.rows[0].status_id = 4;
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, 3);
  assert.equal(properties(h).hardcover_status, 'paused');
  assert.equal(h.mutations.length, 1);
  editProperties(h, { hardcover_rating: null });
  await h.plugin.sync(false);
  assert.equal(h.rows[0].rating, null);
  assert.equal(h.mutations.length, 2);
});

test('field conflicts preserve local edits, allow the other field to sync, and choices apply on the next sync', async () => {
  const h = host();
  h.plugin.setReadingWriteback('rating', true);
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_rating: 4, hardcover_status: 'paused' });
  h.rows[0].rating = 2;
  const previewState = JSON.stringify(h.plugin.state), previewFiles = JSON.stringify([...h.files]);
  await h.plugin.sync(true);
  assert.equal(JSON.stringify(h.plugin.state), previewState);
  assert.equal(JSON.stringify([...h.files]), previewFiles);
  assert.equal(h.mutations.length, 0);
  assert.ok(h.modals.at(-1).contentEl.nodes('li').some(node => node.text.includes('rating — conflict')));
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, 4);
  assert.equal(h.rows[0].rating, 2);
  assert.equal(h.rows[0].status_id, 4);
  assert.equal(h.plugin.state.readingBaselines['7:20'].rating.value, null);
  assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
  await h.buttons.find(button => button.label === 'Keep Obsidian').click();
  assert.equal(h.rows[0].rating, 2);
  await h.plugin.sync(false);
  assert.equal(h.rows[0].rating, 4);
  editProperties(h, { hardcover_rating: 1 });
  h.rows[0].rating = 5;
  await h.plugin.sync(false);
  await h.buttons.filter(button => button.label === 'Keep Hardcover').at(-1).click();
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, 5);
  assert.equal(h.rows[0].rating, 5);
});

test('initial differences, property removal, and unsupported placement never silently upload or overwrite', async () => {
  const h = host();
  await h.plugin.sync(false);
  editProperties(h, { hardcover_rating: 4 });
  h.plugin.setReadingWriteback('rating', true);
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 0);
  assert.equal(properties(h).hardcover_rating, 4);
  await h.buttons.find(button => button.label === 'Keep Hardcover').click();
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, null);
  editProperties(h, { hardcover_rating: undefined });
  await h.plugin.sync(false);
  assert.equal(Object.hasOwn(properties(h), 'hardcover_rating'), false);
  assert.equal(h.mutations.length, 0);
  h.plugin.config.metadataLayout.hardcover_rating = { placement: 'body' };
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 0);
});

test('lost write responses persist intent and reconcile success without retrying mutations across reloads', async () => {
  for (const applied of [true, false]) {
    const h = host();
    h.plugin.setReadingWriteback('rating', true);
    await h.plugin.sync(false);
    editProperties(h, { hardcover_rating: 4 });
    h.failures.lostMutation = applied;
    h.failures.mutation = !applied;
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 1);
    assert.equal(properties(h).hardcover_rating, 4);
    assert.equal(h.saved().readingBaselines['7:20'].rating.pending.to, 4);
    h.plugin.state = structuredClone(h.saved());
    h.failures.lostMutation = h.failures.mutation = false;
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 1);
    if (applied) assert.equal(h.plugin.state.readingBaselines['7:20'].rating.value, 4);
    else assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
  }
});

test('write permissions, changed remote values, changed local properties, and failed intent saves prevent uploads', async () => {
  for (const scenario of ['permission', 'remote', 'local', 'save', 'settings', 'narrowed-scope']) {
    const h = host();
    h.plugin.setReadingWriteback('rating', true);
    await h.plugin.sync(false);
    editProperties(h, { hardcover_rating: 4 });
    if (scenario === 'permission') {
      h.plugin.config.authMethod = 'oauth';
      h.plugin.oauth.accessToken = async () => 'token';
    }
    if (scenario === 'remote') h.hooks.beforeReadingTarget = () => { h.rows[0].rating = 2; };
    if (scenario === 'local') h.hooks.beforeReadingTarget = () => editProperties(h, { hardcover_rating: 3 });
    if (scenario === 'settings') h.hooks.beforeReadingTarget = () => h.plugin.setReadingWriteback('rating', false);
    if (scenario === 'narrowed-scope') {
      h.plugin.config.authMethod = 'oauth';
      h.plugin.oauth.accessToken = async () => 'token';
      h.plugin.oauth.session = () => ({ scopes: ['write:library'] });
      h.hooks.beforeReadingTarget = () => {
        h.plugin.oauth.accessToken = async () => { h.plugin.oauth.session = () => ({ scopes: [] }); return 'token'; };
      };
    }
    if (scenario === 'save') h.failures.save = true;
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 0, scenario);
    assert.equal(properties(h).hardcover_rating, scenario === 'local' ? 3 : 4, scenario);
  }
});

test('disabled fields remain import-only and changing one field never sends the other', async () => {
  const h = host();
  h.plugin.setReadingWriteback('rating', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_rating: 4, hardcover_status: 'paused' });
  await h.plugin.sync(false);
  assert.equal(h.rows[0].status_id, 3);
  assert.equal(properties(h).hardcover_status, 'read', JSON.stringify({notices:h.notices, modals:h.modals.map(m => m.contentEl.nodes('li').map(n=>n.text))}));
  assert.deepEqual(Object.keys(h.mutations[0].object), ['rating']);
});

test('confirmed uploads survive a later note-write failure without uploading twice', async () => {
  const h = host();
  h.plugin.config.metadataLayout.hardcover_rating = { placement: 'both', name: 'my_rating' };
  h.plugin.setReadingWriteback('rating', true);
  await h.plugin.sync(false);
  editProperties(h, { my_rating: 4 });
  h.hooks.beforeProcess = () => { throw new Error('Local write interrupted'); };
  await h.plugin.sync(false);
  assert.equal(h.rows[0].rating, 4);
  assert.equal(h.mutations.length, 1);
  assert.equal(h.saved().readingBaselines['7:20'].rating.value, 4);
  assert.equal(h.plugin.performanceReports.at(-1).outcome, 'failed');
  delete h.hooks.beforeProcess;
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  assert.equal(properties(h).my_rating, 4);
  assert.ok(h.files.get('Books/Private book (20).md').text.includes('**Rating** · 4'));
});

async function twoReadingConflicts() {
  const h = host();
  h.plugin.setReadingWriteback('rating', true);
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_rating: 4, hardcover_status: 'paused' });
  h.rows[0].rating = 2;
  h.rows[0].status_id = 2;
  await h.plugin.sync(false);
  return h;
}

// @lat: [[lat.md/development#Development#Validation#Conflict dialog interaction tests]]
test('conflict dialog disables saved choices and closes after the final choice without publishing', async () => {
  const h = await twoReadingConflicts();
  const modal = h.modals.at(-1);
  assert.equal(modal.isOpen, true);
  const choices = h.buttons.filter(button => button.label.startsWith('Keep '));
  assert.equal(choices.length, 4);
  assert.equal(h.buttons.at(-1).label, 'Close');
  let finishSave;
  const save = h.plugin.save.bind(h.plugin);
  h.plugin.save = () => new Promise(resolve => { finishSave = () => resolve(save()); });
  const first = choices[0].click();
  assert.equal(choices[0].disabled, true);
  assert.equal(choices[1].disabled, true);
  assert.equal(modal.isOpen, true);
  await choices[1].click(); // Opposite choice while saving must not replace the first.
  finishSave();
  await first;
  h.plugin.save = save;
  assert.equal(h.plugin.state.readingBaselines['7:20'].rating.resolution.choice, 'local');
  assert.equal(modal.isOpen, true);
  assert.ok(modal.contentEl.nodes('p').some(node => node.text === '1 choices remaining.'));
  await choices[3].click();
  assert.equal(modal.isOpen, false);
  assert.equal(modal.closes, 1);
  assert.equal(modal.contentEl.children.length, 0);
  assert.equal(h.mutations.length, 0);
  assert.ok(h.notices.includes('Conflict choices saved. Run sync to apply them.'));
});

test('failed conflict choices remain clickable and Close dismisses unresolved choices', async () => {
  const h = await twoReadingConflicts();
  const modal = h.modals.at(-1);
  const choices = h.buttons.filter(button => button.label.startsWith('Keep '));
  h.failures.save = true;
  await choices[0].click();
  assert.equal(choices[0].disabled, false);
  assert.equal(choices[1].disabled, false);
  assert.equal(h.plugin.state.readingBaselines['7:20'].rating.resolution, undefined);
  assert.equal(modal.isOpen, true);
  h.failures.save = false;
  await choices[1].click();
  assert.equal(h.plugin.state.readingBaselines['7:20'].rating.resolution.choice, 'remote');
  h.buttons.find(button => button.label === 'Close').click();
  assert.equal(modal.isOpen, false);
  assert.equal(h.plugin.state.readingBaselines['7:20'].status.resolution, undefined);
  await choices[2].click(); // A dismissed dialog cannot record another choice.
  assert.equal(h.plugin.state.readingBaselines['7:20'].status.resolution, undefined);
});

test('repeated previews and conflict reports replace existing sync dialogs and combine other issues', async () => {
  const h = await twoReadingConflicts();
  const first = h.modals.at(-1);
  h.add('Broken.md', '---\ninvalid YAML\n---\nPrivate notes');
  await h.plugin.sync(false);
  assert.equal(first.isOpen, false);
  assert.equal(h.modals.filter(modal => modal.isOpen).length, 1);
  const report = h.modals.at(-1);
  assert.equal(report.title, 'Reading field conflicts');
  assert.ok(report.contentEl.nodes('li').some(node => node.text.includes('Skipped invalid YAML: Broken.md')));
  await h.plugin.sync(true);
  assert.equal(report.isOpen, false);
  assert.equal(h.modals.filter(modal => modal.isOpen).length, 1);
  assert.equal(h.modals.at(-1).title, 'Sync preview');
});

test('closing a dialog during a save leaves it closed when the save finishes', async () => {
  const h = await twoReadingConflicts();
  const modal = h.modals.at(-1);
  let finishSave;
  const save = h.plugin.save.bind(h.plugin);
  h.plugin.save = () => new Promise(resolve => { finishSave = () => resolve(save()); });
  const saving = h.buttons.find(button => button.label === 'Keep Obsidian').click();
  h.buttons.find(button => button.label === 'Close').click();
  finishSave();
  await saving;
  assert.equal(modal.isOpen, false);
  assert.equal(modal.closes, 1);
  assert.equal(modal.contentEl.children.length, 0);
});

test('Keep Hardcover resolves once; later rating and status edits upload normally after reloading saved state', async () => {
  const h = await twoReadingConflicts();
  const remoteChoices = h.buttons.filter(button => button.label === 'Keep Hardcover');
  for (const button of remoteChoices) await button.click();
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, 2);
  assert.equal(properties(h).hardcover_status, 'currently-reading');
  assert.equal(h.plugin.state.readingBaselines['7:20'].rating.resolution, undefined);
  assert.equal(h.plugin.state.readingBaselines['7:20'].status.resolution, undefined);
  h.plugin.state = structuredClone(h.saved());
  editProperties(h, { hardcover_rating: 4.5, hardcover_status: 'paused' });
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_rating, 4.5);
  assert.equal(properties(h).hardcover_status, 'paused');
  assert.equal(h.rows[0].rating, 4.5);
  assert.equal(h.rows[0].status_id, 4);
  assert.equal(h.mutations.length, 1);
  assert.equal(h.modals.filter(modal => modal.isOpen).length, 0);
});

function sessionRow(overrides = {}) {
  return { id: 101, user_book_id: 1, edition_id: 200, started_at: '2026-12-01', finished_at: null,
    finished_at_precision: 0, progress_pages: 80, edition: { id: 200, book_id: 20, pages: 400, reading_format_id: 1 }, ...overrides };
}
function sessionHost(enabled = ['progressPages', 'started', 'finished']) {
  const h = host();
  h.rows[0].status_id = 2;
  h.rows[0].first_started_reading_date = '2020-01-01';
  h.rows[0].last_read_date = '2020-02-01';
  h.rows[0].user_book_reads = [sessionRow(), sessionRow({ id: 100, started_at: '2020-01-01', finished_at: '2020-02-01', progress_pages: 400 })];
  for (const field of enabled) h.plugin.setReadingWriteback(field, true);
  return h;
}

// @lat: [[lat.md/development#Development#Validation#Reading session integration tests]]
test('session progress and dates use the open read, preview without writes, upload together and import remote-only edits', async () => {
  const h = sessionHost();
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2026-12-01');
  assert.equal(properties(h).hardcover_finished, null);
  assert.equal(properties(h).hardcover_progress_pages, 80);
  editProperties(h, { hardcover_started: '2026-11-30', hardcover_finished: '2026-12-05', hardcover_progress_pages: 200 });
  const state = JSON.stringify(h.plugin.state), files = JSON.stringify([...h.files]), before = h.counts();
  await h.plugin.sync(true);
  assert.equal(JSON.stringify(h.plugin.state), state);
  assert.equal(JSON.stringify([...h.files]), files);
  assert.equal(h.counts().saves, before.saves);
  assert.equal(h.counts().writes, before.writes);
  assert.equal(h.mutations.length, 0);
  assert.ok(h.modals.at(-1).contentEl.nodes('li').some(node => node.text.includes('reading progress — upload') && node.text.includes('session 101, edition 200')));
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.mutations[0])), { id: 101, object: {
    progress_pages: 200, started_at: '2026-11-30', finished_at: '2026-12-05', finished_at_precision: 1
  } });
  assert.equal(h.rows[0].user_book_reads[1].started_at, '2020-01-01');
  assert.equal(h.rows[0].user_book_reads[1].progress_pages, 400);
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  const session = h.rows[0].user_book_reads[0];
  session.started_at = '2026-11-29'; session.finished_at = '2026-12-04'; session.progress_pages = 250;
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2026-11-29');
  assert.equal(properties(h).hardcover_finished, '2026-12-04');
  assert.equal(properties(h).hardcover_progress_pages, 250);
  assert.equal(h.mutations.length, 1);
});

test('session switches import untouched values but preserve local edits for an explicit choice on the new session', async () => {
  for (const dirty of [false, true]) {
    const h = sessionHost();
    await h.plugin.sync(false);
    if (dirty) editProperties(h, { hardcover_progress_pages: 90 });
    h.rows[0].user_book_reads[0].finished_at = '2026-12-04';
    h.rows[0].user_book_reads.unshift(sessionRow({ id: 102, started_at: '2026-12-06', progress_pages: 10 }));
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 0);
    assert.equal(properties(h).hardcover_progress_pages, dirty ? 90 : 10);
    if (dirty) {
      assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
      await h.buttons.filter(button => button.label === 'Keep Obsidian').at(-1).click();
      await h.plugin.sync(false);
      assert.equal(h.mutations[0].id, 102);
      assert.equal(h.rows[0].user_book_reads[1].progress_pages, 80);
      assert.equal(h.rows[0].user_book_reads[0].progress_pages, 90);
    }
  }
});

test('session edition changes and stale conflict choices never retarget an upload silently', async () => {
  const h = sessionHost();
  await h.plugin.sync(false);
  editProperties(h, { hardcover_progress_pages: 90 });
  const session = h.rows[0].user_book_reads[0];
  session.edition_id = 201; session.edition = { ...session.edition, id: 201 };
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 0);
  await h.buttons.filter(button => button.label === 'Keep Obsidian').at(-1).click();
  session.edition_id = 202; session.edition = { ...session.edition, id: 202 };
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 0);
  assert.equal(properties(h).hardcover_progress_pages, 90);
  assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
});

test('no sessions, multiple open sessions, completed reads and audio editions protect local progress without creating sessions', async () => {
  for (const scenario of ['missing', 'ambiguous', 'completed', 'audio', 'too-far']) {
    const h = sessionHost(['progressPages']);
    if (scenario === 'missing') h.rows[0].user_book_reads = [];
    if (scenario === 'completed') h.rows[0].user_book_reads[0].finished_at = '2026-12-04';
    if (scenario === 'audio') h.rows[0].user_book_reads[0].edition.reading_format_id = 2;
    await h.plugin.sync(false);
    editProperties(h, { hardcover_progress_pages: scenario === 'too-far' ? 401 : 90 });
    if (scenario === 'ambiguous') h.rows[0].user_book_reads.push(sessionRow({ id: 102 }));
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 0, scenario);
    assert.equal(properties(h).hardcover_progress_pages, scenario === 'too-far' ? 401 : 90, scenario);
    if (scenario !== 'ambiguous') {
      const button = h.buttons.filter(button => button.label === 'Keep Obsidian').at(-1);
      assert.equal(button.disabled, true, scenario);
      await button.click();
      await h.plugin.sync(false);
      assert.equal(h.mutations.length, 0, scenario);
    }
  }
});

test('session upload intents reconcile lost responses without retrying mutations after saved-state reload', async () => {
  for (const applied of [true, false]) {
    const h = sessionHost();
    await h.plugin.sync(false);
    editProperties(h, { hardcover_progress_pages: 90, hardcover_started: '2026-11-30' });
    h.failures.lostMutation = applied; h.failures.mutation = !applied;
    await h.plugin.sync(false);
    const pending = h.saved().readingBaselines['7:20'].progressPages;
    assert.equal(pending.pending.to, 90); assert.equal(pending.sessionId, 101); assert.equal(pending.editionId, 200);
    h.plugin.state = structuredClone(h.saved());
    h.failures.lostMutation = h.failures.mutation = false;
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 1);
    assert.equal(properties(h).hardcover_progress_pages, 90);
    if (!applied) assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
  }
});

test('session target rechecks catch a new reread, edition change, concurrent dates and note edits before sending', async () => {
  for (const scenario of ['reread', 'edition', 'finished', 'local']) {
    const h = sessionHost();
    await h.plugin.sync(false);
    editProperties(h, { hardcover_progress_pages: 90 });
    h.hooks.beforeReadingTarget = () => {
      const session = h.rows[0].user_book_reads[0];
      if (scenario === 'reread') {
        session.finished_at = '2026-12-04';
        h.rows[0].user_book_reads.unshift(sessionRow({ id: 102, progress_pages: 0 }));
      }
      if (scenario === 'edition') { session.edition_id = 201; session.edition = { ...session.edition, id: 201 }; }
      if (scenario === 'finished') session.finished_at = '2026-12-04';
      if (scenario === 'local') editProperties(h, { hardcover_progress_pages: 91 });
    };
    await h.plugin.sync(false);
    assert.equal(h.mutations.length, 0, scenario);
    assert.equal(properties(h).hardcover_progress_pages, scenario === 'local' ? 91 : 90, scenario);
  }
});

test('date corrections and explicit clearing target the latest completed read without changing older reads', async () => {
  const h = sessionHost(['started', 'finished']);
  h.rows[0].user_book_reads[0].finished_at = '2026-12-05';
  await h.plugin.sync(false);
  editProperties(h, { hardcover_started: '2026-11-30', hardcover_finished: '2026-12-04' });
  await h.plugin.sync(false);
  assert.equal(h.mutations[0].id, 101);
  assert.equal(h.rows[0].user_book_reads[0].finished_at, '2026-12-04');
  editProperties(h, { hardcover_finished: null });
  await h.plugin.sync(false);
  assert.equal(h.rows[0].user_book_reads[0].finished_at, null);
  assert.equal(h.rows[0].user_book_reads[0].finished_at_precision, 0);
  assert.equal(h.rows[0].user_book_reads[1].finished_at, '2020-02-01');
  editProperties(h, { hardcover_started: null });
  await h.plugin.sync(false);
  assert.equal(h.rows[0].user_book_reads[0].started_at, null);
});

test('session fields opt in independently and invalid or removed date properties never upload or get overwritten', async () => {
  const h = sessionHost(['progressPages']);
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2026-12-01'); // Import-only dates use the same selected session.
  editProperties(h, { hardcover_progress_pages: 90, hardcover_started: '2026-12-02' });
  await h.plugin.sync(false);
  assert.deepEqual(Object.keys(h.mutations[0].object), ['progress_pages']);
  assert.equal(properties(h).hardcover_started, '2026-12-01');
  h.plugin.setReadingWriteback('started', true);
  editProperties(h, { hardcover_started: '2026-02-30' });
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  assert.equal(properties(h).hardcover_started, '2026-02-30');
});

test('enabling session fields on existing aggregate dates requires reconciliation before the first upload', async () => {
  const h = sessionHost([]);
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2026-12-01');
  editProperties(h, { hardcover_started: '2020-01-01' }); // Simulate a note imported by the old aggregate-date mapping.
  h.plugin.setReadingWriteback('started', true);
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2020-01-01');
  assert.equal(h.mutations.length, 0);
  await h.buttons.filter(button => button.label === 'Keep Hardcover').at(-1).click();
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, '2026-12-01');
  editProperties(h, { hardcover_started: '2026-11-30' });
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  assert.equal(h.rows[0].user_book_reads[0].started_at, '2026-11-30');
});

test('status side effects defer conflicting session edits while preserving confirmed book-level uploads', async () => {
  const h = sessionHost();
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_status: 'read', hardcover_finished: '2026-12-04' });
  h.hooks.beforeMutation = () => { h.rows[0].user_book_reads[0].finished_at = '2026-12-06'; };
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 1);
  assert.equal(h.mutations[0].object.status_id, 3);
  assert.equal(h.saved().readingBaselines['7:20'].status.value, 3);
  assert.equal(properties(h).hardcover_finished, '2026-12-04');
  delete h.hooks.beforeMutation;
  await h.plugin.sync(false);
  assert.equal(h.modals.at(-1).title, 'Reading field conflicts');
  await h.buttons.filter(button => button.label === 'Keep Obsidian').at(-1).click();
  await h.plugin.sync(false);
  assert.equal(h.mutations.length, 2);
  assert.equal(h.mutations[1].id, 101);
  assert.equal(h.rows[0].user_book_reads[0].finished_at, '2026-12-04');
});

test('session completion status changes return to Obsidian on the next sync', async () => {
  const h = sessionHost();
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  editProperties(h, { hardcover_finished: '2026-12-05' });
  await h.plugin.sync(false);
  assert.equal(h.rows[0].status_id, 3);
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_status, 'read');
  assert.equal(h.mutations.length, 1);
});

// @lat: [[lat.md/development#Development#Validation#Reading field preview totals tests]]
test('preview counts every field-conflicted book before sampling and classifies upload-only books as updates', async () => {
  const h = host();
  for (let id = 30; id < 36; id++) {
    h.rows.push({ ...h.rows[1], id: id - 27, book_id: id });
    h.catalogs.push({ ...h.catalogs[0], id, title: `Book ${id}`, slug: `book-${id}` });
  }
  h.plugin.setReadingWriteback('rating', true);
  h.plugin.setReadingWriteback('status', true);
  await h.plugin.sync(false);
  const path = id => id < 30 ? `Books/Private book (${id}).md` : `Books/Book ${id} (${id}).md`;
  for (const row of h.rows.slice(0, 6)) {
    editProperties(h, { hardcover_rating: 4 }, path(row.book_id));
    row.rating = 2;
  }
  editProperties(h, { hardcover_status: 'paused' });
  h.rows[0].status_id = 2; // Two conflicting fields on this book still count as one book.
  editProperties(h, { hardcover_rating: 4.5 }, path(h.rows[6].book_id));
  const before = h.counts(), state = JSON.stringify(h.plugin.state), files = JSON.stringify([...h.files]), remote = JSON.stringify(h.rows);
  await h.plugin.sync(true);
  const root = h.modals.at(-1).contentEl;
  assert.deepEqual(root.nodes('dd').map(node => node.text), ['0', '1', '1', '6']);
  assert.ok(root.nodes('p').some(node => node.text === 'Reading fields: 1 to upload, 0 to download; 7 conflicts across 6 books.'));
  assert.ok(root.nodes('h3').some(node => node.text === 'Reading changes and conflicts (8)'));
  assert.equal(root.nodes('li').filter(node => node.text.includes(' — conflict;')).length, 5);
  for (const details of root.nodes('details')) { details.open = true; details.listeners.toggle(); }
  assert.equal(root.nodes('li').filter(node => node.text.includes(' — conflict;')).length, 7);
  assert.equal(h.counts().writes, before.writes);
  assert.equal(h.counts().saves, before.saves);
  assert.equal(JSON.stringify(h.plugin.state), state);
  assert.equal(JSON.stringify([...h.files]), files);
  assert.equal(JSON.stringify(h.rows), remote);
  assert.equal(h.mutations.length, 0);
});

test('preview counts note conflicts and field conflicts once per book when they overlap', async () => {
  const h = await twoReadingConflicts();
  const entry = h.files.get('Books/Private book (20).md');
  entry.text += '\n<!-- hardcover-sync:field:start hardcover_title -->\nBroken marker';
  h.add('Duplicate.md', h.files.get('Books/Private book (21).md').text);
  await h.plugin.sync(true);
  const root = h.modals.at(-1).contentEl;
  assert.deepEqual(root.nodes('dd').map(node => node.text), ['0', '0', '0', '2']);
  assert.ok(root.nodes('p').some(node => node.text === 'Reading fields: 0 to upload, 0 to download; 2 conflicts across 1 book.'));
  assert.equal(h.mutations.length, 0);
});

// @lat: [[lat.md/development#Development#Validation#Paired reading date tests]]
test('reread dates always come from one session, including import-only and partially enabled sync-back', async () => {
  for (const enabled of [[], ['rating'], ['started'], ['finished'], ['progressPages']]) {
    const h = sessionHost(enabled);
    // These are the old cross-session book aggregates, never suitable as a pair.
    h.rows[0].first_started_reading_date = '2019-01-16';
    h.rows[0].last_read_date = '2025-04-26';
    h.rows[0].user_book_reads[0].started_at = '2025-03-30';
    h.rows[0].user_book_reads[0].finished_at = '2025-04-26';
    await h.plugin.sync(false);
    assert.equal(properties(h).hardcover_started, '2025-03-30', String(enabled));
    assert.equal(properties(h).hardcover_finished, '2025-04-26', String(enabled));
    h.rows[0].user_book_reads.unshift(sessionRow({ id: 102, started_at: '2026-12-06', finished_at: null, progress_pages: 10 }));
    await h.plugin.sync(true);
    assert.equal(properties(h).hardcover_started, '2025-03-30');
    assert.equal(properties(h).hardcover_finished, '2025-04-26');
    await h.plugin.sync(false);
    assert.equal(properties(h).hardcover_started, '2026-12-06');
    assert.equal(properties(h).hardcover_finished, null); // No previous read's finish leaks into the new reread.
    assert.equal(h.mutations.length, 0);
  }
});

test('empty session dates do not borrow book aggregates, and ambiguous sessions leave import-only notes untouched', async () => {
  const h = sessionHost([]);
  h.rows[0].user_book_reads[0].started_at = null;
  h.rows[0].user_book_reads[0].finished_at = '2025-04-26';
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, null);
  assert.equal(properties(h).hardcover_finished, '2025-04-26');
  h.rows[0].user_book_reads = [sessionRow(), sessionRow({ id: 102 })];
  const text = h.files.get('Books/Private book (20).md').text;
  await h.plugin.sync(false);
  assert.equal(h.files.get('Books/Private book (20).md').text, text);
  assert.equal(h.mutations.length, 0);
  h.rows[0].user_book_reads = [];
  await h.plugin.sync(false);
  assert.equal(properties(h).hardcover_started, null);
  assert.equal(properties(h).hardcover_finished, null);
});

// @lat: [[lat.md/development#Development#Validation#Unified sync-back tests]]
test('the unified sync-back switch enables or disables all fields and clears only changed baselines', async () => {
  const h = sessionHost();
  await h.plugin.sync(false);
  const progressBaseline = h.plugin.state.readingBaselines['7:20'].progressPages;
  h.plugin.setSyncBack(true);
  assert.ok(Object.values(h.plugin.config.readingWriteback).every(Boolean));
  assert.equal(h.plugin.state.readingBaselines['7:20'].progressPages, progressBaseline);
  h.plugin.setSyncBack(false);
  assert.ok(Object.values(h.plugin.config.readingWriteback).every(value => value === false));
  assert.equal(Object.keys(h.plugin.state.readingBaselines).length, 0);
  h.plugin.setSyncBack(true);
  assert.equal(Object.keys(h.plugin.state.readingBaselines).length, 0);
});
