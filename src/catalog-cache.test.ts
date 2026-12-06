import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CatalogCache, CATALOG_CACHE_MAX_AGE_MS } from './catalog-cache.ts';
import type { CatalogCacheData } from './catalog-cache.ts';
import { HardcoverClient } from './api.ts';
import { TEST_BOOKS } from './test-fixtures.ts';

function readRow(entryId: number, started_at: string | null = '2026-01-02', finished_at: string | null = '2026-01-03') {
  return { id: entryId + 90, user_book_id: entryId, edition_id: null, edition: null,
    started_at, finished_at, finished_at_precision: 1, progress_pages: 100 };
}
const rows = [20, 21, 22].map((id, i) => ({ id: i + 10, book_id: id, edition_id: null, edition: null, status_id: 3, rating: 4, starred: true,
  date_added: '2026-01-01', first_started_reading_date: '2026-01-02', last_read_date: '2026-01-03',
  open_reads: [], user_book_reads: [readRow(i + 10)], has_review: true, review_markdown: 'Original review' }));
const catalog = rows.map(row => ({ id: row.book_id, title: `Title ${row.book_id}`, slug: `book-${row.book_id}`,
  contributions: [{ author: { name: 'Author' } }], pages: 200, description: 'Original description' }));

async function library(cache?: unknown, options: { refresh?: boolean; user?: number; entries?: typeof rows; catalog?: typeof catalog; failAfterCatalog?: boolean } = {}) {
  const queries: string[] = [], catalogIds: number[][] = [];
  const client = new HardcoverClient(async request => {
    const { query, variables } = JSON.parse(request.body ?? '') as { query: string; variables: { after: number; ids: number[] } };
    queries.push(query);
    let data: unknown;
    if (query.startsWith('query Viewer')) data = { me: [{ id: options.user ?? 7 }] };
    else if (query.startsWith('query Library')) {
      if (options.failAfterCatalog && catalogIds.length) throw new Error('Interrupted library');
      data = { user_books: (options.entries ?? rows).filter(row => row.id > variables.after).slice(0, 2) };
    } else {
      catalogIds.push(variables.ids);
      data = { books: (options.catalog ?? catalog).filter(book => variables.ids.includes(book.id)) };
    }
    return { status: 200, json: { data } };
  }, 'secret', async () => {});
  return { ...(await client.library(text => text, { catalogCache: cache, refreshCatalog: options.refresh })), queries, catalogIds };
}

// @lat: [[lat.md/development#Development#Validation#Catalog cache tests]]
void test('catalog cache expires after seven days, rejects bad stored entries and isolates accounts and snapshots', () => {
  const time = 1000000000;
  const cache = new CatalogCache(7, undefined, false, () => time);
  cache.put(TEST_BOOKS[0]);
  const saved = cache.snapshot(), id = TEST_BOOKS[0].id;
  assert.equal(saved.entries[String(id)].book.title, TEST_BOOKS[0].title);
  assert.doesNotMatch(JSON.stringify(saved), /progressPages|rating|review|starred|status|started|finished|dateAdded/);
  const fresh = new CatalogCache(7, saved, false, () => time + CATALOG_CACHE_MAX_AGE_MS - 1);
  const book = fresh.get(id)!;
  book.catalog.genres.push('Local edit');
  assert.deepEqual(fresh.snapshot().entries[String(id)].book.catalog.genres, TEST_BOOKS[0].catalog.genres);
  assert.equal(new CatalogCache(7, saved, false, () => time + CATALOG_CACHE_MAX_AGE_MS).get(id), undefined);
  assert.equal(new CatalogCache(7, saved, false, () => time - 1).get(id), undefined);
  assert.equal(new CatalogCache(8, saved, false, () => time).get(id), undefined);
  assert.equal(new CatalogCache(7, { ...saved, version: 2 }, false, () => time).get(id), undefined);
  assert.equal(new CatalogCache(7, saved, true, () => time).get(id), undefined);
  const ancient = new CatalogCache(7, undefined, false, () => time);
  ancient.put({ ...TEST_BOOKS[0], catalog: { ...TEST_BOOKS[0].catalog, releaseYear: -200 } });
  assert.equal(new CatalogCache(7, ancient.snapshot(), false, () => time).get(id)?.catalog.releaseYear, -200);
  for (const corrupt of [null, [], { version: 1, userId: 7, entries: [] },
    { ...saved, entries: { [id]: { fetchedAt: time, book: { title: 'Incomplete' } } } },
    { ...saved, entries: { [id]: { fetchedAt: NaN, book: TEST_BOOKS[0] } } }]) {
    assert.equal(new CatalogCache(7, corrupt, false, () => time).get(id), undefined);
  }
});

void test('warm cache matches full fetching, keeps all library pages and fetches only missing catalog entries', async () => {
  const cold = await library();
  assert.equal(cold.queries.length, 6);
  const input = JSON.stringify(cold.catalogCache);
  const warm = await library(cold.catalogCache);
  assert.deepEqual(warm.books, cold.books);
  assert.equal(warm.queries.length, 4);
  assert.deepEqual(warm.catalogIds, []);
  assert.equal(JSON.stringify(cold.catalogCache), input);
  const incomplete = structuredClone(cold.catalogCache);
  delete incomplete.entries['21'];
  incomplete.entries['22'].book.catalog.genres = null as unknown as string[];
  const repaired = await library(incomplete);
  assert.deepEqual(repaired.catalogIds, [[21], [22]]);
  assert.deepEqual(repaired.books, cold.books);
  const otherAccount = await library(cold.catalogCache, { user: 8 });
  assert.equal(otherAccount.catalogIds.length, 2);
  assert.equal(otherAccount.catalogCache.userId, 8);
  const removed = await library(cold.catalogCache, { entries: [rows[0]] });
  assert.deepEqual(Object.keys(removed.catalogCache.entries), ['20']);
});

void test('personal records and reviews stay fresh while catalog corrections require expiry or an explicit refresh', async () => {
  const cold = await library();
  const changedRows = [{ ...rows[0], status_id: 2, rating: null as unknown as number, starred: false,
    date_added: null as unknown as string, first_started_reading_date: null as unknown as string,
    last_read_date: null as unknown as string, user_book_reads: [{ ...rows[0].user_book_reads[0], started_at: null, finished_at: null, progress_pages: 12 }], review_markdown: 'New review' }];
  const corrected = [{ ...catalog[0], title: 'Corrected title', description: 'Corrected description' }];
  const cached = await library(cold.catalogCache, { entries: changedRows, catalog: corrected });
  assert.equal(cached.books[0].title, catalog[0].title);
  assert.equal(cached.books[0].status, 2);
  assert.equal(cached.books[0].rating, null);
  assert.equal(cached.books[0].starred, false);
  assert.equal(cached.books[0].dateAdded, null);
  assert.equal(cached.books[0].started, null);
  assert.equal(cached.books[0].finished, null);
  assert.equal(cached.books[0].progressPages, 12);
  assert.equal(cached.books[0].review?.markdown, 'New review');
  const refreshed = await library(cold.catalogCache, { entries: changedRows, catalog: corrected, refresh: true });
  const reference = await library(undefined, { entries: changedRows, catalog: corrected });
  assert.deepEqual(refreshed.books, reference.books);
  const expired: CatalogCacheData = structuredClone(cold.catalogCache);
  for (const entry of Object.values(expired.entries)) entry.fetchedAt = Date.now() - CATALOG_CACHE_MAX_AGE_MS;
  assert.deepEqual((await library(expired, { entries: changedRows, catalog: corrected })).books, reference.books);
});

void test('interrupted refresh and missing metadata reject the run without modifying the prior cache', async () => {
  const cold = await library(), previous = JSON.stringify(cold.catalogCache);
  await assert.rejects(library(cold.catalogCache, { refresh: true, failAfterCatalog: true }), /Interrupted library/);
  await assert.rejects(library(cold.catalogCache, { refresh: true, catalog: [] }), /missing book metadata/);
  assert.equal(JSON.stringify(cold.catalogCache), previous);
});
