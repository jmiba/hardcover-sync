import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearTimeout, setTimeout } from 'node:timers';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { HardcoverClient, ReviewCancelled, ReviewPublicationUncertain } from './api.ts';
import type { Http, ReviewTarget } from './api.ts';
import { confirmReview, planReviewImport, reviewDraft } from './review.ts';
import { DEFAULT_REVIEW_HEADING, reviewHeadingText } from './review-heading.ts';

// Node runs this test file in isolation and has no Obsidian window.
Object.defineProperty(globalThis, 'window', { value: { setTimeout, clearTimeout } });

const target: ReviewTarget = { entryId: 99, bookId: 42, title: 'Book', slug: 'book', markdown: 'old', legacyReview: null, spoilers: false, visibility: 1 };
const draft = { bookId: 42, markdown: 'new' };

// @lat: [[lat.md/development#Development#Validation#Review heading tests]]
void test('configurable review headings preserve legacy sections and use the same boundaries for import and publishing', async () => {
  const heading = 'Meine Rezension (Notizen + Bewertung)';
  const remote = { markdown: 'Meine Rezension.\n\n### Details\nMehr Text.', hasReview: true };
  const note = { path: 'Book.md', frontmatter: { hardcover_id: 42 } };
  const empty = `# Buch\n\n## ${heading}\n\n## My notes\nPrivat\n`;
  const first = await planReviewImport(empty, remote, undefined, heading);
  assert.equal(first.kind, 'import');
  assert.equal(first.body, empty.replace(`## ${heading}\n\n`, `## ${heading}\n\n${remote.markdown}\n\n`));
  assert.equal(reviewDraft({ ...note, body: first.body }, 'hardcover_id', [], heading).markdown, remote.markdown);
  assert.equal((await planReviewImport(first.body, remote, first.fingerprint, heading)).kind, 'matched');
  assert.equal((await planReviewImport(first.body.replace('Mehr Text.', 'Lokal bearbeitet.'), remote, first.fingerprint, heading)).kind, 'skip');
  const added = await planReviewImport('# Buch\n', remote, undefined, heading);
  assert.equal(added.kind, 'import');
  assert.match(added.body, /## Meine Rezension \(Notizen \+ Bewertung\)/);
  for (const legacy of ['My review', 'Review', 'mY   ReVieW ###']) {
    const body = `## ${legacy}\n\n## My notes\nPrivate\n`;
    const imported = await planReviewImport(body, remote, undefined, heading);
    assert.equal(imported.kind, 'import');
    assert.ok(imported.body.startsWith(`## ${legacy}\n`));
    assert.ok(!imported.body.includes(`## ${heading}`));
    assert.equal(reviewDraft({ ...note, body: imported.body }, 'hardcover_id', [], heading).markdown, remote.markdown);
  }
  const spaced = '##  MEINE   REZENSION (NOTIZEN + BEWERTUNG) ###\r\n\r\nText\r\n\r\n## Notes\r\nPrivate';
  assert.equal(reviewDraft({ ...note, body: spaced }, 'hardcover_id', [], heading).markdown, 'Text');
  assert.equal(reviewDraft({ ...note, body: '## My review\nText' }, 'hardcover_id', [], 'my review').markdown, 'Text');
  for (const duplicate of ['My review', 'Review', heading]) {
    const ambiguous = `## ${heading}\nOne\n\n## Other\nNotes\n\n## ${duplicate}\nTwo\n`;
    assert.throws(() => reviewDraft({ ...note, body: ambiguous }, 'hardcover_id', [], heading), /only one/);
    const plan = await planReviewImport(ambiguous, remote, undefined, heading);
    assert.equal(plan.kind, 'conflict');
    assert.ok(plan.reason.includes(heading));
  }
  for (const body of [`### ${heading}\nNested`, `> ## ${heading}\n> Quoted`, `~~~md\n## ${heading}\nExample\n~~~`]) {
    assert.throws(() => reviewDraft({ ...note, body }, 'hardcover_id', [], heading), /Add text/);
  }
  assert.equal((await planReviewImport(empty, { markdown: 'Opening\n\n## Review\nExtra section', hasReview: true }, undefined, heading)).kind, 'conflict');
});

void test('review heading validation defaults empty values and rejects section-level changes and built-in collisions', () => {
  assert.equal(reviewHeadingText(), DEFAULT_REVIEW_HEADING);
  assert.equal(reviewHeadingText('  '), DEFAULT_REVIEW_HEADING);
  assert.equal(reviewHeadingText('  Meine\t Rezension  '), 'Meine Rezension');
  for (const invalid of ['## My reviews', 'Review ###', 'One\nTwo', 'My notes', 'HARDCOVER  BOOK INFO', null]) {
    assert.throws(() => reviewHeadingText(invalid), /review.*heading/i);
  }
});

void test('the review preview opens on hosts that assign Modal.isOpen and closes after confirming publication', async () => {
  let submit: (() => Promise<void>) | undefined;
  const notices: string[] = [];
  class Element {
    empty(): void {}
    setText(): void {}
    createEl(): Element { return new Element(); }
    createDiv(): Element { return new Element(); }
  }
  class Modal {
    declare isOpen: boolean;
    contentEl = new Element();
    constructor() { this.isOpen = false; }
    open(): void { this.isOpen = true; this.onOpen(); }
    close(): void { this.isOpen = false; this.onClose(); }
    onOpen(): void {}
    onClose(): void {}
    setTitle(): void {}
  }
  class Setting {
    setName(): this { return this; }
    addButton(configure: (button: Button) => void): this { configure(new Button()); return this; }
    addToggle(): this { return this; }
  }
  class Button {
    setButtonText(): this { return this; }
    setCta(): this { return this; }
    setDisabled(): this { return this; }
    onClick(handler: () => Promise<void>): this { submit = handler; return this; }
  }
  const { text } = buildSync({ entryPoints: ['src/review-modal.ts'], bundle: true, format: 'cjs',
    platform: 'node', external: ['obsidian'], write: false }).outputFiles[0];
  const module: { exports: unknown } = { exports: {} };
  runInNewContext(text, { module, require: () => ({ Modal, Setting, Notice: class {
    constructor(message: string) { notices.push(message); }
  } }) });
  const { ReviewPreviewModal } = module.exports as typeof import('./review-modal.ts');
  let submitted = 0;
  const modal = new ReviewPreviewModal({} as ConstructorParameters<typeof ReviewPreviewModal>[0], 7, target, draft.markdown,
    async () => ++submitted === 1 ? { ...target, markdown: 'Changed on Hardcover' } : 'published');
  assert.equal(modal.isPreviewActive, false);
  modal.open();
  assert.equal(modal.isPreviewActive, true);
  assert.equal(submitted, 0);
  assert.ok(submit);
  await submit();
  assert.equal(modal.isPreviewActive, true);
  assert.deepEqual(notices, []);
  await submit();
  assert.equal(modal.isPreviewActive, false);
  assert.deepEqual(notices, ['Review published to Hardcover.']);
});

void test('an ambiguous write is confirmed by a read of the same review without resending the mutation', async () => {
  for (const savedSpoilers of [true, false]) {
    let reads = 0, writes = 0;
    const client = {
      viewer: async () => 7,
      reviewTarget: async () => ++reads === 1 ? target : { ...target, markdown: '\r\nnew\r\n', spoilers: savedSpoilers },
      publishReview: async () => { writes++; throw new ReviewPublicationUncertain(); }
    };
    const result = confirmReview(client, 7, draft, target, true, () => {});
    if (savedSpoilers) assert.equal(await result, 'published');
    else await assert.rejects(result, /Could not confirm publication/);
    assert.equal(reads, 2);
    assert.equal(writes, 1);
  }
});

void test('imports into new or empty sections and updates only the untouched imported text', async () => {
  const remote = { markdown: 'My Hardcover review.', hasReview: true };
  const initial = await planReviewImport('# Book\n\n## Review\n\n  ## My notes\n\nPrivate\n', remote);
  assert.equal(initial.kind, 'import');
  assert.equal(initial.body, '# Book\n\n## Review\n\nMy Hardcover review.\n\n  ## My notes\n\nPrivate\n');
  const added = await planReviewImport('# Another book\n', remote);
  assert.equal(added.kind, 'import');
  assert.equal(added.body, '# Another book\n\n## My review\n\nMy Hardcover review.\n');
  assert.equal((await planReviewImport('## Review\n\n## My review\n', remote)).kind, 'conflict');
  assert.deepEqual(await planReviewImport(initial.body, remote), { kind: 'matched', fingerprint: initial.fingerprint });
  const changed = await planReviewImport(initial.body, { ...remote, markdown: 'Updated on Hardcover.' }, initial.fingerprint);
  assert.equal(changed.kind, 'import');
  assert.equal(changed.body, initial.body.replace('My Hardcover review.', 'Updated on Hardcover.'));
  assert.deepEqual(await planReviewImport(initial.body, { markdown: null, hasReview: false }, initial.fingerprint), { kind: 'skip' });
});

void test('preserves local drafts on initial sync, after editing or clearing an import, and when both sides change', async () => {
  const old = { markdown: 'Original', hasReview: true };
  const fresh = { markdown: 'Changed remotely', hasReview: true };
  const initial = await planReviewImport('# Book\n', old);
  assert.equal(initial.kind, 'import');
  const edited = initial.body.replace('Original', 'Changed locally');
  assert.equal((await planReviewImport(edited, fresh)).kind, 'conflict');
  assert.equal((await planReviewImport(edited, old, initial.fingerprint)).kind, 'skip');
  assert.equal((await planReviewImport(edited, fresh, initial.fingerprint)).kind, 'conflict');
  const published = await planReviewImport(edited, { ...old, markdown: 'Changed locally' }, initial.fingerprint);
  assert.equal(published.kind, 'matched');
  assert.equal((await planReviewImport(edited, fresh, published.fingerprint)).kind, 'import');
  assert.equal((await planReviewImport('# Book\n', fresh, initial.fingerprint)).kind, 'conflict');
  assert.equal((await planReviewImport('## Review\n\nOriginal\n', { markdown: null, hasReview: true })).kind, 'conflict');
  assert.equal((await planReviewImport('## Review\n\n', { ...old, markdown: 'Opening\n\n## Other\n\nTail' })).kind, 'conflict');
  assert.equal((await planReviewImport('## Review\n\n', { ...old, markdown: '<!-- hardcover-sync:field hardcover_title -->' })).kind, 'conflict');
});

void test('publishes only the top-level review section and rejects ambiguous or empty drafts', () => {
  const note = { path: 'Book.md', frontmatter: { book: '42', url: 'https://hardcover.app/books/book/' } };
  const extract = (body: string) => reviewDraft({ ...note, body }, 'book', ['url']);
  assert.deepEqual(extract('```md\n## Review\nexample\n```\n\n## Review\r\n\r\n    code\r\n\r\n### Detail\r\nWords\r\n\r\nMy notes\r\n--------\r\nprivate'), {
    bookId: 42, slug: 'book', markdown: '    code\r\n\r\n### Detail\r\nWords'
  });
  assert.throws(() => extract('> ## Review\n> quoted'), /Add text/);
  assert.throws(() => extract('## Review\n\n## My notes\nprivate'), /Add text/);
  assert.throws(() => extract('## Review\none\n## Other\nwords\n## Review\ntwo'), /only one/);
  assert.throws(() => extract('## Review\none\n## My review\ntwo'), /only one/);
  assert.equal(extract('## My review\n\nNew heading\n\n## My notes\nprivate').markdown, 'New heading');
  assert.throws(() => reviewDraft({ ...note, frontmatter: { ...note.frontmatter, alternate: 'https://hardcover.app/books/another' } }, 'book', ['url', 'alternate']), /disagree/);
});

void test('requires a new confirmation after a remote edit and skips an identical review', async () => {
  let writes = 0;
  let account = 7;
  const latest = { ...target, markdown: 'edited remotely' };
  const client = {
    viewer: async () => account, reviewTarget: async () => latest,
    publishReview: async () => { writes++; }
  };
  assert.deepEqual(await confirmReview(client, 7, draft, target, false, () => {}), latest);
  assert.equal(await confirmReview(client, 7, { ...draft, markdown: latest.markdown }, latest, false, () => {}), 'unchanged');
  account = 8;
  await assert.rejects(confirmReview(client, 7, draft, latest, false, () => {}), /account changed/);
  assert.equal(writes, 0);
  account = 7;
  assert.equal(await confirmReview(client, 7, draft, latest, true, () => {}), 'published');
  assert.equal(writes, 1);
});

void test('targets one entry in the signed-in library and rejects inconsistent book links', async () => {
  const client = new HardcoverClient(async request => {
    const body = JSON.parse(request.body ?? '') as { variables: unknown };
    assert.deepEqual(body.variables, { where: { user_id: { _eq: 7 }, book: { slug: { _eq: 'book' } } } });
    return { status: 200, json: { data: { user_books: [{ id: 99, user_id: 7, book_id: 42,
      has_review: true, review_markdown: 'old', review_has_spoilers: false, privacy_setting_id: 1,
      book: { title: 'Book', slug: 'different' } }] } } };
  }, 'token', async () => {});
  await assert.rejects(client.reviewTarget(7, { slug: 'book' }), /do not match/);
});

void test('sends only review fields and does not retry failures or send a cancelled preview', async () => {
  let outcome: 'success' | 'forbidden' | 'lost' = 'success';
  const calls: Parameters<Http>[0][] = [];
  const client = new HardcoverClient(async request => {
    calls.push(request);
    if (outcome === 'forbidden') return { status: 401, json: {} };
    if (outcome === 'lost') throw new Error('timeout');
    return { status: 200, json: { data: { update_user_book: { id: null, error: null,
      user_book: { id: 99, book_id: 42, review_markdown: 'new\r\n', review_has_spoilers: true } } } } };
  }, async rejected => { assert.equal(rejected, undefined); return 'token'; }, async () => {});
  await assert.rejects(client.publishReview(target, 'new', true, () => { throw new ReviewCancelled('Preview closed'); }), /Preview closed/);
  assert.equal(calls.length, 0);
  await client.publishReview(target, 'new', true, () => {});
  const body = JSON.parse(calls[0].body ?? '') as { variables: unknown };
  assert.deepEqual(body.variables, { id: 99, object: { review_markdown: 'new', review_has_spoilers: true } });
  outcome = 'forbidden';
  await assert.rejects(client.publishReview(target, 'new', true, () => {}), /denied write access/);
  outcome = 'lost';
  await assert.rejects(client.publishReview(target, 'new', true, () => {}), /Open a new preview/);
  assert.equal(calls.length, 3);
});
