import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planReadingSync, readingValue } from './reading-sync.ts';
import type { ReadingBaseline } from './reading-sync.ts';
import { DEFAULT_FIELDS } from './core.ts';
import type { Book } from './core.ts';
import { resolveLayout } from './book-layout.ts';
import { HardcoverClient } from './api.ts';

Object.defineProperty(globalThis, 'window', { value: { setTimeout, clearTimeout } });

const book: Book = { entryId: 10, id: 20, title: 'Book', slug: 'book', authors: [], status: 3, rating: 3, starred: false,
  dateAdded: null, started: null, finished: null, progressPages: null,
  catalog: { subtitle: null, description: null, pages: null, releaseDate: null, releaseYear: null, coverUrl: null, genres: [] } };
const layout = resolveLayout({}, DEFAULT_FIELDS);
const note = (rating: unknown) => ({ path: 'Book.md', frontmatter: { hardcover_rating: rating } });
const baseline: ReadingBaseline = { path: 'Book.md', property: 'hardcover_rating', entryId: 10, value: 3 };
const enabled = { rating: true, status: false };

// @lat: [[lat.md/development#Development#Validation#Reading field planning tests]]
void test('three-way planning distinguishes uploads, downloads, agreement, conflicts, and initial differences', () => {
  for (const [local, remote, direction] of [[4, 3, 'upload'], [3, 4, 'download'], [4, 4, 'equal'], [4, 5, 'conflict']] as const) {
    const result = planReadingSync({ ...book, rating: remote }, note(local), layout, enabled, { rating: baseline });
    assert.equal(result.changes[0].direction, direction);
    assert.equal(result.book.rating, direction === 'upload' || direction === 'conflict' ? local : remote);
  }
  assert.equal(planReadingSync(book, note(4), layout, enabled).changes[0].direction, 'conflict');
  assert.equal(planReadingSync(book, note(3), layout, enabled).changes[0].direction, 'equal');
  assert.equal(planReadingSync(book, { path: 'Book.md', frontmatter: {} }, layout, enabled).changes[0].direction, 'download');
});

void test('baselines follow entry, note and property identity; stale choices and uncertain writes cannot silently overwrite', () => {
  for (const changed of [{ path: 'Other.md' }, { property: 'old_rating' }, { entryId: 11 }]) {
    assert.equal(planReadingSync(book, note(4), layout, enabled, { rating: { ...baseline, ...changed } }).changes[0].direction, 'conflict');
  }
  const resolved = { ...baseline, resolution: { local: 4, remote: 3, choice: 'local' as const } };
  assert.equal(planReadingSync(book, note(4), layout, enabled, { rating: resolved }).changes[0].direction, 'upload');
  assert.equal(planReadingSync(book, note(5), layout, enabled, { rating: resolved }).changes[0].direction, 'conflict');
  assert.equal(planReadingSync({ ...book, rating: 2 }, note(4), layout, enabled, { rating: resolved }).changes[0].direction, 'conflict');
  const pending = { ...baseline, pending: { from: 3, to: 4 } };
  assert.equal(planReadingSync(book, note(4), layout, enabled, { rating: pending }).changes[0].direction, 'conflict');
  assert.equal(planReadingSync({ ...book, rating: 4 }, note(4), layout, enabled, { rating: pending }).changes[0].direction, 'equal');
});

void test('rating clearing is explicit, invalid input and missing properties are protected, and mappings determine the source', () => {
  assert.equal(readingValue('rating', null), null);
  for (const invalid of ['', '4', -1, 6, NaN, {}, undefined]) assert.throws(() => readingValue('rating', invalid));
  for (const invalid of [null, 3, 'finished', '']) assert.throws(() => readingValue('status', invalid));
  assert.equal(readingValue('status', 'did-not-finish'), 5);
  assert.equal(planReadingSync(book, note(null), layout, enabled, { rating: baseline }).changes[0].direction, 'upload');
  assert.ok(planReadingSync(book, { path: 'Book.md', frontmatter: {} }, layout, enabled, { rating: baseline }).blocked);
  assert.ok(planReadingSync(book, note('bad'), layout, enabled, { rating: baseline }).blocked);
  const renamed = resolveLayout({ hardcover_rating: { placement: 'both', name: 'my_rating' } }, DEFAULT_FIELDS);
  assert.equal(planReadingSync(book, { path: 'Book.md', frontmatter: { my_rating: 3 } }, renamed, enabled).changes[0].property, 'my_rating');
});

// @lat: [[lat.md/development#Development#Validation#Reading field API tests]]
void test('reading API scopes targets to one account and sends only opted fields with a verified response', async () => {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  let wrongAccount = false, missingRating = false;
  const client = new HardcoverClient(async request => {
    const data = JSON.parse(request.body!) as { query: string; variables: { object: { rating?: number | null } } }; calls.push(data);
    const row = { id: 10, user_id: wrongAccount ? 8 : 7, book_id: 20, status_id: 3, rating: '3' };
    if (data.query.startsWith('query ReadingTarget')) return { status: 200, json: { data: { user_books: [row] } } };
    return { status: 200, json: { data: { update_user_book: { id: 10, user_book: { ...row, rating: missingRating ? undefined : data.variables.object.rating } } } } };
  }, 'secret', async () => {});
  const target = await client.readingTarget(7, 20);
  assert.deepEqual(calls[0].variables, { user: 7, book: 20 });
  await client.updateReading(target, { rating: null }, () => {});
  assert.deepEqual(calls[1].variables, { id: 10, object: { rating: null } });
  missingRating = true;
  await assert.rejects(client.updateReading(target, { rating: 4 }, () => {}));
  wrongAccount = true;
  await assert.rejects(client.readingTarget(7, 20));
});

void test('mutation failures send once, invalid changes send nothing, and cancellation is checked after token acquisition', async () => {
  let calls = 0, cancelled = false;
  const client = new HardcoverClient(async () => { calls++; throw new Error('lost response'); }, async () => { cancelled = true; return 'token'; }, async () => {});
  const target = { entryId: 10, userId: 7, bookId: 20, rating: 3, status: 3 };
  await assert.rejects(client.updateReading(target, { rating: 4 }, () => {}));
  assert.equal(calls, 1);
  await assert.rejects(client.updateReading(target, { status: 99 }, () => {}));
  assert.equal(calls, 1);
  await assert.rejects(client.updateReading(target, { rating: 4 }, () => { assert.equal(cancelled, true); throw new Error('cancel'); }));
  assert.equal(calls, 1);
});

// @lat: [[lat.md/development#Development#Validation#Reading session planning tests]]
void test('session fields validate calendar dates, null clearing, page units, chronology and edition totals', () => {
  for (const value of ['2026-02-30', '2026-13-01', '2026-1-01', 'today', '', undefined, new Date()])
    assert.throws(() => readingValue('started', value));
  assert.equal(readingValue('finished', '2024-02-29'), '2024-02-29');
  assert.equal(readingValue('finished', null), null);
  for (const value of [-1, 1.5, '100', NaN, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => readingValue('progressPages', value));
  assert.equal(readingValue('progressPages', 0), 0);
  const sessionBook = { ...book, readingSession: { id: 101, entryId: 10, editionId: 200,
    started: '2026-12-01', finished: null, progressPages: 80, pages: 400, format: 1, finishedPrecision: 0 } };
  const baseline = { path: 'Book.md', property: 'hardcover_progress_pages', entryId: 10, value: 80, sessionId: 101, editionId: 200 };
  const plan = (progress: number) => planReadingSync(sessionBook, { path: 'Book.md', frontmatter: { hardcover_progress_pages: progress } }, layout,
    { progressPages: true }, { progressPages: baseline });
  assert.equal(plan(90).changes[0].direction, 'upload');
  assert.equal(plan(401).changes[0].canKeepLocal, false);
  const dates = planReadingSync(sessionBook, { path: 'Book.md', frontmatter: { hardcover_started: '2026-12-05', hardcover_finished: '2026-12-04' } }, layout,
    { started: true, finished: true }, {
      started: { ...baseline, property: 'hardcover_started', value: '2026-12-01' },
      finished: { ...baseline, property: 'hardcover_finished', value: null }
    });
  assert.ok(dates.changes.every(change => change.direction === 'conflict' && change.canKeepLocal === false));
});

const rawSession = { id: 101, user_book_id: 10, edition_id: 200, started_at: '2026-12-01', finished_at: null,
  finished_at_precision: 0, progress_pages: 80, edition: { id: 200, book_id: 20, pages: 400, reading_format_id: 1 } };

// @lat: [[lat.md/development#Development#Validation#Reading session API tests]]
void test('session API chooses the single open read over a newer historical read and sends only selected fields', async () => {
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  let response = { ...rawSession };
  const client = new HardcoverClient(async request => {
    const data = JSON.parse(request.body!) as { query: string; variables: { object: Record<string, unknown> } };
    calls.push(data);
    if (data.query.startsWith('query ReadingTarget')) return { status: 200, json: { data: { user_books: [{ id: 10, user_id: 7, book_id: 20, status_id: 2, rating: null,
      open_reads: [rawSession], user_book_reads: [{ ...rawSession, id: 102, finished_at: '2026-12-02' }] }] } } };
    response = { ...response, ...data.variables.object };
    return { status: 200, json: { data: { update_user_book_read: { id: 101, error: null, user_book_read: response } } } };
  }, 'secret', async () => {});
  const target = await client.readingTarget(7, 20, true);
  assert.equal(target.readingSession?.id, 101);
  const saved = await client.updateSession(target, target.readingSession, { progressPages: 100, finished: '2026-12-05' }, () => {});
  assert.equal(saved.progressPages, 100);
  assert.deepEqual(calls[1].variables, { id: 101, object: { progress_pages: 100, finished_at: '2026-12-05', finished_at_precision: 1 } });
  assert.doesNotMatch(calls[1].query, /update_user_book\(/);
});

void test('session API rejects foreign identities, ambiguous open reads, malformed dates and inconsistent mutation echoes', async () => {
  for (const issue of ['owner', 'edition', 'date', 'ambiguous', 'echo', 'partial', 'lost']) {
    let writes = 0;
    const session = structuredClone(rawSession);
    if (issue === 'owner') session.user_book_id = 11;
    if (issue === 'edition') session.edition.book_id = 21;
    if (issue === 'date') session.started_at = '2026-02-30';
    const client = new HardcoverClient(async request => {
      const data = JSON.parse(request.body!) as { query: string };
      if (data.query.startsWith('query ReadingTarget')) return { status: 200, json: { data: { user_books: [{ id: 10, user_id: 7, book_id: 20, status_id: 2, rating: null,
        open_reads: issue === 'ambiguous' ? [session, { ...session, id: 102 }] : [session], user_book_reads: [session] }] } } };
      writes++;
      if (issue === 'lost') throw new Error('Response lost');
      return { status: 200, json: { ...(issue === 'partial' ? { errors: ['partial'] } : {}), data: { update_user_book_read: { id: 101,
        user_book_read: { ...session, id: issue === 'echo' ? 102 : 101, progress_pages: 90 } } } } };
    }, 'secret', async () => {});
    if (['owner', 'edition', 'date'].includes(issue)) { await assert.rejects(client.readingTarget(7, 20, true)); continue; }
    const target = await client.readingTarget(7, 20, true);
    if (issue === 'ambiguous') { assert.ok(target.sessionIssue); assert.match(target.sessionIssue, /Multiple open/); assert.equal(target.readingSession, undefined); continue; }
    await assert.rejects(client.updateSession(target, target.readingSession!, { progressPages: 90 }, () => {}));
    assert.equal(writes, 1);
  }
});
