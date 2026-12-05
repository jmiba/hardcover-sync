import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { parser as markdown } from '@lezer/markdown';
import { hideSyncMarkers } from './preview-markers.ts';
import { DEFAULT_FIELDS, bookProperties, canonicalUrl, isInFolder, planSync, vaultPath } from './core.ts';
import { TEST_BOOKS } from './test-fixtures.ts';
import type { Frontmatter } from './core.ts';
import { BOOK_FIELDS, BOOK_INFO_PLACEHOLDER, DEFAULT_METADATA_LAYOUT, bookOutput, defaultBookTemplate, planBookLayout, renderBookBody, resolveLayout } from './book-layout.ts';
import type { BookField, LayoutSettings } from './book-layout.ts';
import { TemplateBookContext } from './template-book.ts';

// @lat: [[lat.md/development#Development#Validation#Body text escaping tests]]
void test('body fields keep ordinary ampersands and repair old HTML encoding without changing properties or personal text', () => {
  const book = { ...TEST_BOOKS[0], catalog: { ...TEST_BOOKS[0].catalog,
    genres: ['Action & Adventure', 'R&D', '3 < 5 > 1'] } };
  const layout = resolveLayout({ hardcover_genres: { placement: 'both' } }, DEFAULT_FIELDS);
  const output = bookOutput(book, DEFAULT_FIELDS, layout);
  assert.deepEqual(output.properties.hardcover_genres, book.catalog.genres);
  assert.equal(output.fields.hardcover_genres, 'Action & Adventure, R&D, 3 \\< 5 \\> 1');
  const personal = '\n\n## My notes\n\nKeep my &amp; examples & personal writing.\n';
  const note = { path: 'Books/Example.md', frontmatter: { ...output.properties, personal: 'Unchanged & <text>' },
    body: '# My heading\n\n<!-- hardcover-sync:field:start hardcover_genres -->\nAction &amp; Adventure\n<!-- hardcover-sync:field:end hardcover_genres -->' + personal };
  const actions = planSync([book], [note], 'Books');
  const [action] = planBookLayout(actions, new Map([[note.path, note]]), DEFAULT_FIELDS, layout, {});
  assert.equal(action.kind, 'update');
  assert.deepEqual(action.remove, []);
  const body = renderBookBody(note.body, output);
  assert.ok(body.includes('\nAction & Adventure, R&D, 3 \\< 5 \\> 1\n'));
  assert.ok(body.startsWith('# My heading\n'));
  assert.ok(body.endsWith(personal));
  const updated = { ...note, body };
  const [repeat] = planBookLayout(planSync([book], [updated], 'Books'), new Map([[note.path, updated]]), DEFAULT_FIELDS, layout, {});
  assert.equal(repeat.kind, 'unchanged');
  assert.equal(renderBookBody(body, output), body);
});

void test('body escaping preserves literal entities and markup as text, including new title and subtitle headings', () => {
  const description = 'Research & Development <em>literal</em> <https://example.test>\n> quote\n# heading\n' +
    '<!-- hardcover-sync:field:end hardcover_description -->\n&amp; &copy; &#38; &#x26; &unknown; *literal*';
  const book = { ...TEST_BOOKS[0], title: 'R&D <draft>', authors: ['A & B'],
    catalog: { ...TEST_BOOKS[0].catalog, subtitle: 'Art & Science', description } };
  const output = bookOutput(book, DEFAULT_FIELDS, resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS));
  const rendered = output.fields.hardcover_description;
  const escapes = new Set<number>();
  markdown.parse(rendered).iterate({ enter(node) {
    assert.ok(!['Entity', 'HTMLTag', 'HTMLBlock', 'Emphasis', 'Link', 'Blockquote', 'ATXHeading1'].includes(node.name), node.name);
    if (node.name === 'Escape') escapes.add(node.from);
  } });
  // Recover visible text from the actual Markdown parse, rather than decoding entities.
  assert.equal(rendered.split('').filter((_character, index) => !escapes.has(index)).join(''), description);
  const template = defaultBookTemplate(book);
  assert.ok(template.startsWith('# R&D \\<draft\\>\n\n## Art & Science\n'));
  assert.equal(output.fields.hardcover_authors, 'A & B');
});

void test('Live Preview hides only standalone Hardcover markers and Source mode shows them again', () => {
  const toggle = StateEffect.define<boolean>();
  const livePreview = StateField.define<boolean>({
    create: () => true,
    update: (value, transaction) => transaction.effects.find(effect => effect.is(toggle))?.value ?? value
  });
  const hidden = hideSyncMarkers(livePreview);
  const marker = '<!-- hardcover-sync:field:start hardcover_authors -->';
  const state = EditorState.create({
    doc: [marker, 'An author', '<!-- my comment -->', '~~~markdown', marker, '~~~',
      '<!-- hardcover-sync:field:end hardcover_authors -->'].join('\n'),
    extensions: [livePreview, hidden]
  });
  const ranges: string[] = [];
  state.field(hidden).between(0, state.doc.length, (from, to) => {
    assert.equal(from, to);
    ranges.push(state.doc.lineAt(from).text);
  });
  assert.deepEqual(ranges, [marker, '<!-- hardcover-sync:field:end hardcover_authors -->']);
  const source = state.update({ effects: toggle.of(false) }).state;
  assert.equal(source.field(hidden).size, 0);
  assert.equal(source.doc.toString(), state.doc.toString());
  assert.equal(source.update({ effects: toggle.of(true) }).state.field(hidden).size, 2);
});

void test('Templater receives the current book only during creation of the matching note', async () => {
  const book = TEST_BOOKS[0];
  const context = new TemplateBookContext();
  const config = { template_file: { path: 'Templates/Book.md' }, target_file: { path: 'Books/New.md' } };
  assert.throws(() => context.get(config), /only while Hardcover Sync is creating/);
  await assert.rejects(context.run(book, config.template_file.path, config.target_file.path, async () => {
    assert.throws(() => context.get({ ...config, target_file: { path: 'Books/Other.md' } }));
    assert.throws(() => context.get({ ...config, template_file: { path: 'Templates/Other.md' } }));
    const data = context.get(config);
    assert.equal(data.id, book.id);
    assert.equal(data.url, `https://hardcover.app/books/${book.slug}`);
    assert.equal(data.statusName, 'read');
    assert.deepEqual(data.catalog.genres, book.catalog.genres);
    assert.equal(data.field('hardcover_genres'), '<!-- hardcover-sync:field hardcover_genres -->');
    data.catalog.genres.push('Template-only edit');
    assert.ok(!context.get(config).catalog.genres.includes('Template-only edit'));
    config.target_file.path = 'Books/Renamed.md';
    assert.equal(context.get(config).title, book.title);
    throw new Error('Template failed');
  }), /Template failed/);
  assert.throws(() => context.get(config), /only while Hardcover Sync is creating/);
});

void test('the built-in book template matches the requested layout and preserves later personal writing', () => {
  const book = { ...TEST_BOOKS[0], catalog: { ...TEST_BOOKS[0].catalog, coverUrl: 'https://example.test/cover.jpg' } };
  const layout = resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS);
  const output = bookOutput(book, DEFAULT_FIELDS, layout);
  const body = renderBookBody(defaultBookTemplate(book), output);
  const visible = body.replace(/^<!-- hardcover-sync:field:(?:start|end) [a-z_]+ -->\n/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  assert.equal(visible, [
    '# The Lantern Library \\(demo\\)', '## A Library After Dark', 'Example Author',
    '![Book cover](<https://example.test/cover.jpg>)', '## HardCover book info',
    'A librarian discovers a second collection visible only by lantern light\\.',
    '### Genres', 'Fantasy, Mystery', '## My review', '## My notes'
  ].join('\n\n'));
  const changed = { ...book, authors: ['Updated Author'], catalog: { ...book.catalog, description: 'New description' } };
  const updated = renderBookBody(body + 'My own paragraph.\n', bookOutput(changed, DEFAULT_FIELDS, layout));
  assert.ok(updated.includes('Updated Author'));
  assert.ok(!updated.includes('Example Author'));
  assert.ok(updated.includes('New description'));
  assert.ok(updated.endsWith('My own paragraph.\n'));
  assert.equal(renderBookBody(updated, bookOutput(changed, DEFAULT_FIELDS, layout)), updated);
});

void test('default YAML duplicates displayed metadata but leaves description body-only and subtitle and starred placeholder-only', () => {
  const book = { ...TEST_BOOKS[0], catalog: { ...TEST_BOOKS[0].catalog, coverUrl: 'https://example.test/cover.jpg' } };
  const output = bookOutput(book, DEFAULT_FIELDS, resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS));
  const expected = bookProperties(book, DEFAULT_FIELDS);
  delete expected.hardcover_description;
  delete expected.hardcover_subtitle;
  delete expected.hardcover_starred;
  assert.deepEqual(output.properties, expected);
  const body = renderBookBody(defaultBookTemplate(book), output);
  const note = { path: 'Book.md', body, frontmatter: output.properties };
  const [action] = planBookLayout(planSync([book], [note], 'Books'), new Map([[note.path, note]]),
    DEFAULT_FIELDS, resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS), { [book.id]: Object.keys(output.properties) });
  assert.equal(action.kind, 'unchanged');
  assert.equal(body.match(/## HardCover book info/g)?.length, 1);
  assert.ok(!body.includes('### Description'));
  assert.ok(!body.includes('Starred'));
  assert.equal(output.fields.hardcover_starred, book.starred ? 'Yes' : 'No');
  // Saved layouts retain the previous implicit YAML default and explicit aliases.
  const saved = structuredClone(DEFAULT_METADATA_LAYOUT);
  delete saved.hardcover_starred;
  assert.equal(bookOutput(book, DEFAULT_FIELDS, resolveLayout(saved, DEFAULT_FIELDS)).properties.hardcover_starred, book.starred);
  saved.hardcover_starred = { placement: 'both', name: 'my_starred' };
  const explicit = bookOutput(book, DEFAULT_FIELDS, resolveLayout(saved, DEFAULT_FIELDS));
  assert.equal(explicit.properties.my_starred, book.starred);
  assert.ok(renderBookBody('', explicit).includes('Starred'));
});

void test('the built-in book template omits absent subtitles and keeps empty field slots for later metadata', () => {
  const book = TEST_BOOKS[1];
  const template = defaultBookTemplate(book);
  assert.ok(!template.includes('\n## \n'));
  assert.ok(!template.includes('null'));
  const output = bookOutput(book, DEFAULT_FIELDS, resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS));
  const body = renderBookBody(template, output);
  assert.deepEqual(body.match(/^## .+$/gm), ['## HardCover book info', '## My review', '## My notes']);
  const changed = { ...book, catalog: { ...book.catalog, description: 'Available later', genres: ['History'] } };
  const updated = renderBookBody(body, bookOutput(changed, DEFAULT_FIELDS, resolveLayout(DEFAULT_METADATA_LAYOUT, DEFAULT_FIELDS)));
  assert.ok(updated.includes('Available later'));
  assert.ok(updated.includes('History'));
});

void test('book metadata can move out of YAML and aliases can be renamed repeatedly', () => {
  const book = TEST_BOOKS[0];
  const path = 'Existing.md';
  const body = 'My introduction\n\n' + BOOK_INFO_PLACEHOLDER + '\n\nMy ending\n';
  const note = { path, body, frontmatter: { ...bookProperties(book, DEFAULT_FIELDS), tags: ['mine'] } };
  const settings: LayoutSettings = {};
  for (const field of Object.keys(BOOK_FIELDS) as BookField[]) settings[field] = { placement: 'off' };
  settings.hardcover_description = { placement: 'body' };
  settings.hardcover_authors = { placement: 'yaml', name: 'authors' };
  const layout = resolveLayout(settings, DEFAULT_FIELDS);
  const plan = (source: typeof note, managed = {}) => planBookLayout(
    planSync([book], [source], 'Books'), new Map([[path, source]]), DEFAULT_FIELDS, layout, managed
  )[0];
  const first = plan(note);
  assert.equal(first.kind, 'update');
  assert.deepEqual(first.output.properties, { hardcover_id: book.id, authors: book.authors });
  assert.ok(first.remove.includes('hardcover_description'));
  assert.ok(first.remove.includes('hardcover_authors'));
  assert.ok(!first.remove.includes('tags'));
  const formatted = renderBookBody(body, first.output);
  assert.match(formatted, /^My introduction[\s\S]+librarian[\s\S]+My ending\n$/);
  assert.equal(renderBookBody(formatted, first.output), formatted);
  assert.equal(renderBookBody(formatted, { ...first.output, bodyFields: [] }), body);
  const updated = { ...note, body: formatted, frontmatter: { ...first.output.properties, tags: ['mine'] } } as typeof note;
  assert.equal(plan(updated, { [book.id]: Object.keys(first.output.properties) }).kind, 'unchanged');
  settings.hardcover_authors = { placement: 'yaml', name: 'writers' };
  const renamed = planBookLayout(planSync([book], [updated], 'Books'), new Map([[path, updated]]),
    DEFAULT_FIELDS, resolveLayout(settings, DEFAULT_FIELDS), { [book.id]: Object.keys(first.output.properties) })[0];
  assert.deepEqual(renamed.remove, ['authors']);
  assert.deepEqual(renamed.output.properties.writers, book.authors);
});

void test('individual body placeholders refresh in place without copying fields to YAML or the shared section', () => {
  const book = {
    ...TEST_BOOKS[0],
    catalog: { ...TEST_BOOKS[0].catalog, coverUrl: 'https://example.test/cover.jpg', description: null }
  };
  const layout = resolveLayout({
    hardcover_cover_url: { placement: 'off' },
    hardcover_description: { placement: 'off' },
    hardcover_date_added: { placement: 'off' },
    hardcover_genres: { placement: 'body' }
  }, DEFAULT_FIELDS);
  const source = [
    '<!-- hardcover-sync:field hardcover_cover_url -->', '', '## My notes', 'My own writing.', '',
    '## About the book', '<!-- hardcover-sync:field hardcover_description -->', '',
    '<!-- hardcover-sync:field hardcover_genres -->', '',
    '<!-- hardcover-sync:field hardcover_date_added -->', '', 'Final paragraph.'
  ].join('\n');
  const output = bookOutput(book, DEFAULT_FIELDS, layout);
  for (const key of ['hardcover_cover_url', 'hardcover_description', 'hardcover_date_added', 'hardcover_genres']) {
    assert.ok(!Object.hasOwn(output.properties, key));
  }
  const first = renderBookBody(source, output);
  assert.match(first, /!\[Book cover\].+\n<!--[\s\S]*## My notes\nMy own writing\./);
  assert.match(first, /Fantasy, Mystery/);
  assert.match(first, /\n2026\\-10\\-20\n/);
  assert.equal(first.match(/Fantasy, Mystery/g)?.length, 1);
  assert.ok(!first.includes('## Hardcover book info'));
  assert.equal(renderBookBody(first, output), first);
  const updated = bookOutput({
    ...book, dateAdded: '2026-10-21',
    catalog: { ...book.catalog, coverUrl: null, description: 'A new description', genres: ['Fiction'] }
  }, DEFAULT_FIELDS, layout);
  const second = renderBookBody(first, updated);
  assert.ok(!second.includes('cover.jpg'));
  assert.match(second, /## About the book[\s\S]+A new description[\s\S]+Fiction[\s\S]+Final paragraph\.$/);
  assert.match(second, /\n2026\\-10\\-21\n/);
  assert.doesNotMatch(second, /\n2026\\-10\\-20\n/);
  assert.ok(!second.includes('Fantasy'));
  const broken = second.replace('<!-- hardcover-sync:field:end hardcover_description -->', '');
  assert.throws(() => renderBookBody(broken, updated), /Repair the Hardcover field markers/);
});

void test('field blocks remove their old padding and leave one Markdown paragraph break around nearby headings', () => {
  const output = bookOutput(TEST_BOOKS[0], DEFAULT_FIELDS, []);
  const source = [
    '## Subtitle', '', '', '<!-- hardcover-sync:field:start hardcover_authors -->', '',
    'Example Author', '', '<!-- hardcover-sync:field:end hardcover_authors -->',
    '## Personal Notes', '', 'Keep the spacing in this note.', '', '', 'Another paragraph.'
  ].join('\n');
  const formatted = renderBookBody(source, output);
  assert.equal(formatted, [
    '## Subtitle', '', '<!-- hardcover-sync:field:start hardcover_authors -->',
    'Example Author', '<!-- hardcover-sync:field:end hardcover_authors -->', '',
    '## Personal Notes', '', 'Keep the spacing in this note.', '', '', 'Another paragraph.'
  ].join('\n'));
  assert.equal(renderBookBody(formatted, output), formatted);
});

void test('YAML and body placement adds a cover to existing notes and respects individual template placement', () => {
  const book = { ...TEST_BOOKS[0], catalog: { ...TEST_BOOKS[0].catalog, coverUrl: 'https://example.test/cover.jpg' } };
  const layout = resolveLayout({
    hardcover_cover_url: { placement: 'both', name: 'image' },
    hardcover_authors: { placement: 'both', name: 'authors' }
  }, DEFAULT_FIELDS);
  const output = bookOutput(book, DEFAULT_FIELDS, layout);
  assert.equal(output.properties.image, book.catalog.coverUrl);
  assert.deepEqual(output.properties.authors, book.authors);
  const existing = renderBookBody('## Personal Notes\n\nKeep this.\n', output);
  assert.match(existing, /Keep this\.[\s\S]+## Hardcover book info[\s\S]+!\[Book cover\]/);
  assert.equal(renderBookBody(existing, output), existing);
  const fromTemplate = renderBookBody('<!-- hardcover-sync:field hardcover_cover_url -->\n\n## Personal Notes\n', output);
  assert.match(fromTemplate, /!\[Book cover\][\s\S]+## Personal Notes/);
  assert.equal(fromTemplate.match(/cover\.jpg/g)?.length, 1);
});

void test('metadata placement recognizes a renamed URL and rejects colliding names or damaged markers', () => {
  const book = TEST_BOOKS[0];
  const note = { path: 'URL only.md', frontmatter: { source: `https://hardcover.app/books/${book.slug}` },
    body: '<!-- hardcover-sync:book-info:start -->\nMy writing' };
  const layout = resolveLayout({ hardcover_url: { placement: 'yaml', name: 'source' } }, DEFAULT_FIELDS);
  const actions = planSync([book], [note], 'Books', DEFAULT_FIELDS, 'source');
  assert.equal(actions[0].path, note.path);
  assert.equal(planBookLayout(actions, new Map([[note.path, note]]), DEFAULT_FIELDS, layout, {})[0].kind, 'conflict');
  assert.throws(() => resolveLayout({
    hardcover_authors: { placement: 'yaml', name: 'people' },
    hardcover_title: { placement: 'yaml', name: 'People' }
  }, DEFAULT_FIELDS), /unique YAML property name/);
});

void test('IDs find moved notes; authoritative properties update without replacing personal metadata', () => {
  const note = { path: 'Elsewhere/my title.md', frontmatter: { hardcover_id: String(TEST_BOOKS[0].id), personal: 'retain' } };
  const plan = planSync(TEST_BOOKS, [note], 'Books');
  assert.equal(plan[0].path, note.path); assert.equal(plan[0].kind, 'update');
  const result: Frontmatter = { ...note.frontmatter, ...bookProperties(TEST_BOOKS[0], DEFAULT_FIELDS) };
  assert.equal(result.personal, 'retain'); assert.equal(result.hardcover_status, 'read');
  assert.equal(planSync(TEST_BOOKS, [{ path: note.path, frontmatter: result }], 'Books')[0].kind, 'unchanged');
});

void test('invalid YAML allows unrelated book sync and protects occupied paths and possible matches', () => {
  const [read, reading] = TEST_BOOKS;
  const broken = { path: 'Archive/Clipping.md', frontmatter: {}, invalidFrontmatter: 'Title: "A clipped article' };
  const linked = { path: 'Elsewhere/A book.md', frontmatter: { hardcover_id: read.id } };
  const actions = planSync(TEST_BOOKS, [broken, linked], 'Books');
  assert.deepEqual(actions.map(action => action.kind), ['update', 'create', 'create']);
  const [, , wantedAction] = actions;
  const occupied = { ...broken, path: wantedAction.path };
  const moved = { ...broken, invalidFrontmatter: broken.invalidFrontmatter + '\nhardcover_id: ' + reading.id };
  const byUrl = { ...broken, invalidFrontmatter: broken.invalidFrontmatter + '\nsource: https://hardcover.app/books/' + reading.slug };
  for (const possibleMatch of [moved, byUrl]) {
    const [, readingConflict, wantedConflict] = planSync(TEST_BOOKS, [linked, occupied, possibleMatch], 'Books');
    assert.equal(readingConflict.kind, 'conflict');
    assert.equal(readingConflict.path, possibleMatch.path);
    assert.equal(wantedConflict.kind, 'conflict');
    assert.equal(wantedConflict.path, occupied.path);
  }
});
void test('URL-only notes match canonical Hardcover URLs; hostile hosts do not', () => {
  const book = TEST_BOOKS[0];
  assert.equal(planSync([book], [{ path: 'book.md', frontmatter: { hardcover_url: `https://hardcover.app/books/${book.slug}/?tracking=1` } }], 'Books')[0].kind, 'update');
  assert.equal(canonicalUrl(`https://hardcover.app.evil.test/books/${book.slug}`), undefined);
  assert.equal(canonicalUrl(`https://user:password@hardcover.app/books/${book.slug}`), undefined);
});
void test('duplicate IDs and contradicting IDs/URLs are conflicts', () => {
  const [a, b] = TEST_BOOKS;
  assert.equal(planSync([a], [1, 2].map(i => ({ path: `${i}.md`, frontmatter: { hardcover_id: a.id } })), 'Books')[0].kind, 'conflict');
  assert.equal(planSync([a, b], [{ path: 'mixed.md', frontmatter: { hardcover_id: a.id, hardcover_url: `https://hardcover.app/books/${b.slug}` } }], 'Books').every(a => a.kind === 'conflict'), true);
});
void test('removed ratings and stars clear values, and paused books update existing notes only', () => {
  const book = { ...TEST_BOOKS[0], status: 4, rating: null, starred: false };
  assert.equal(planSync([book], [], 'Books')[0].kind, 'unchanged');
  const action = planSync([book], [{ path: 'book.md', frontmatter: { hardcover_id: book.id, hardcover_rating: 5, hardcover_starred: true } }], 'Books')[0];
  assert.equal(action.kind, 'update');
  assert.equal(bookProperties(book, DEFAULT_FIELDS).hardcover_rating, null);
  assert.equal(bookProperties(book, DEFAULT_FIELDS).hardcover_starred, false);
});
void test('folder exclusions include nested notes while preserving similarly named folders', () => {
  assert.ok(isInFolder('Archive/Templates', 'Archive/Templates'));
  assert.ok(isInFolder('Archive/Templates/Prompts/Example.md', 'Archive/Templates'));
  assert.ok(!isInFolder('Archive/Templates-old/Example.md', 'Archive/Templates'));
  assert.ok(!isInFolder('Archive/Books.md', 'Archive/Templates'));
});
void test('unsafe paths and duplicate/reserved property mappings are rejected', () => {
  for (const path of ['../notes', '/tmp/books', 'Books/.obsidian', 'Books/../notes']) assert.throws(() => vaultPath(path));
  assert.throws(() => planSync(TEST_BOOKS, [], 'Books', { ...DEFAULT_FIELDS, rating: 'hardcover_status' }));
  assert.throws(() => planSync(TEST_BOOKS, [], 'Books', { ...DEFAULT_FIELDS, id: '__proto__' }));
});

void test('reading sync preserves previously imported highlights and their legacy link', () => {
  const book = TEST_BOOKS[0];
  const highlights = '<!-- hardcover-sync:highlights:start -->\n## Kindle highlights\n\n> My saved quote\n<!-- hardcover-sync:highlights:end -->';
  const note = { path: 'Existing.md', body: '# My book\n\n' + highlights + '\n\nMy thoughts.\n',
    frontmatter: { hardcover_id: book.id, nextcloud_note_id: 42 } };
  const layout = resolveLayout({ hardcover_description: { placement: 'body' } }, DEFAULT_FIELDS);
  const [action] = planBookLayout(planSync([book], [note], 'Books'), new Map([[note.path, note]]),
    DEFAULT_FIELDS, layout, {});
  const body = renderBookBody(note.body, action.output);
  assert.ok(body.includes(highlights));
  assert.ok(body.includes('My thoughts.'));
  assert.ok(!action.remove.includes('nextcloud_note_id'));
  assert.equal({ ...note.frontmatter, ...action.output.properties }.nextcloud_note_id, 42);
  assert.equal(renderBookBody(body, action.output), body);
});
