import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HardcoverClient, ReviewCancelled } from './api.ts';
import type { Http, ReviewTarget } from './api.ts';
import { confirmReview, planReviewImport, reviewDraft } from './review.ts';

const target: ReviewTarget = { entryId: 99, bookId: 42, title: 'Book', slug: 'book', markdown: 'old', legacyReview: null, spoilers: false, visibility: 1 };
const draft = { bookId: 42, markdown: 'new' };

void test('imports into new or empty sections and updates only the untouched imported text', async () => {
  const remote = { markdown: 'My Hardcover review.', hasReview: true };
  const initial = await planReviewImport('# Book\n\n## Review\n\n  ## My notes\n\nPrivate\n', remote);
  assert.equal(initial.kind, 'import');
  assert.equal(initial.body, '# Book\n\n## Review\n\nMy Hardcover review.\n\n  ## My notes\n\nPrivate\n');
  const added = await planReviewImport('# Another book\n', remote);
  assert.equal(added.kind, 'import');
  assert.equal(added.body, '# Another book\n\n## Review\n\nMy Hardcover review.\n');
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
    return { status: 200, json: { data: { update_user_book: { id: 99, error: null,
      user_book: { id: 99, book_id: 42, review_markdown: 'new', review_has_spoilers: true } } } } };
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
