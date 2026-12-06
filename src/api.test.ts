import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HardcoverClient } from './api.ts';
import type { Http } from './api.ts';
import { DEFAULT_FIELDS, bookProperties, planSync } from './core.ts';

const row = { id: 10, book_id: 20, edition_id: null, edition: null, status_id: 3, rating: '4.5', starred: true, date_added: '2026-10-01', first_started_reading_date: null, last_read_date: '2026-11-20', open_reads: [], user_book_reads: [{ id: 100, user_book_id: 10, edition_id: null, edition: null, started_at: null, finished_at: '2026-11-20', finished_at_precision: 1, progress_pages: 100 }] };
const catalog = { id: 20, title: 'Physical or digital', slug: 'physical-or-digital', contributions: [{ author: { name: 'Example' } }] };

const editionBook = { ...catalog, subtitle: 'Book subtitle', description: 'Book description', pages: 400,
  release_date: '1980-01-02', release_year: 1980, cached_image: { url: 'https://images.example.test/book.jpg' },
  cached_tags: { Genre: [{ tag: 'Science fiction' }] } };
const edition = { id: 200, book_id: 20, title: 'Translated edition', subtitle: 'Edition subtitle', pages: 320,
  release_date: '2022-03-04', release_year: 2022, cached_image: { url: 'https://images.example.test/edition.jpg' },
  contributions: [{ author: { name: 'Edition author' } }] };

async function editionLibrary(entry: Record<string, unknown>, cache?: unknown) {
  const requests: string[] = [];
  const client = new HardcoverClient(async request => {
    const { query, variables } = JSON.parse(request.body ?? '') as { query: string; variables: { after: number } };
    requests.push(query);
    const data = query.startsWith('query Viewer') ? { me: [{ id: 7 }] }
      : query.startsWith('query Library') ? { user_books: variables.after ? [] : [{ ...row, ...entry }] }
        : { books: [editionBook] };
    return { status: 200, json: { data } };
  }, 'token', async () => {});
  return { ...await client.library(undefined, { catalogCache: cache }), requests };
}

// @lat: [[lat.md/development#Development#Validation#Selected edition tests]]
void test('selected edition metadata overrides book values while book identity and personal records stay intact', async () => {
  const result = await editionLibrary({ edition_id: edition.id, edition });
  const book = result.books[0];
  assert.equal(book.id, 20);
  assert.equal(book.slug, catalog.slug);
  assert.equal(book.title, edition.title);
  assert.deepEqual(book.authors, ['Edition author']);
  assert.equal(book.rating, 4.5);
  assert.equal(book.progressPages, 100);
  assert.equal(book.finished, row.last_read_date);
  assert.deepEqual(book.catalog, { subtitle: edition.subtitle, description: editionBook.description,
    pages: edition.pages, releaseDate: edition.release_date, releaseYear: edition.release_year,
    coverUrl: edition.cached_image.url, genres: ['Science fiction'] });
  assert.equal(bookProperties(book, DEFAULT_FIELDS).hardcover_pages, 320);
  assert.match(result.requests[1], /edition_id\s+edition\s*\{/);
  assert.match(result.requests[1], /id book_id title subtitle pages release_date release_year cached_image/);
  assert.match(result.requests[1], /user_id: \{_eq: \$user\}/);
  assert.equal(result.catalogCache.entries['20'].book.title, catalog.title);
  assert.equal(result.catalogCache.entries['20'].book.catalog.pages, editionBook.pages);
  assert.doesNotMatch(JSON.stringify(result.catalogCache), /Translated edition|Edition author|edition_id/);
});

void test('missing or unavailable editions and empty edition fields fall back to book values independently', async () => {
  const base = (await editionLibrary({})).books[0];
  for (const entry of [
    { edition_id: null, edition: null },
    { edition_id: edition.id, edition: null },
    { edition_id: edition.id, edition: { ...edition, title: ' ', subtitle: '', pages: null,
      release_date: null, release_year: null, cached_image: null, contributions: [] } },
    { edition_id: edition.id, edition: { ...edition, title: null, subtitle: null, pages: 0,
      release_date: null, release_year: null, cached_image: { url: 'javascript:alert(1)' },
      contributions: [{ author: { name: ' ' } }] } }
  ]) assert.deepEqual((await editionLibrary(entry)).books[0], base);
  const partial = (await editionLibrary({ edition_id: edition.id,
    edition: { ...edition, pages: null, release_year: null, subtitle: null } })).books[0];
  assert.equal(partial.title, edition.title);
  assert.equal(partial.catalog.pages, editionBook.pages);
  assert.equal(partial.catalog.subtitle, editionBook.subtitle);
  assert.equal(partial.catalog.releaseYear, 2022);
  assert.equal(partial.catalog.releaseDate, edition.release_date);
});

void test('edition changes and clearing the selection bypass a warm book cache without extra requests', async () => {
  const first = await editionLibrary({ edition_id: edition.id, edition });
  const saved = JSON.stringify(first.catalogCache);
  const entry = { edition_id: 201, edition: { ...edition, id: 201, title: 'Another edition', pages: 500 } };
  const warm = await editionLibrary(entry, first.catalogCache);
  const cold = await editionLibrary(entry);
  assert.deepEqual(warm.books, cold.books);
  assert.equal(warm.books[0].catalog.pages, 500);
  assert.equal(warm.requests.length, 3);
  assert.ok(warm.requests.every(query => !query.startsWith('query Catalog')));
  const corrected = await editionLibrary({ edition_id: 201, edition: { ...entry.edition, pages: 501 } }, warm.catalogCache);
  assert.equal(corrected.books[0].catalog.pages, 501);
  const cleared = await editionLibrary({ edition_id: null, edition: null }, corrected.catalogCache);
  assert.deepEqual(cleared.books, (await editionLibrary({})).books);
  assert.equal(JSON.stringify(first.catalogCache), saved);
});

void test('inconsistent edition identity and malformed edition metadata reject the whole library', async () => {
  for (const invalid of [
    { edition_id: edition.id, edition: { ...edition, id: 999 } },
    { edition_id: edition.id, edition: { ...edition, book_id: 999 } },
    { edition_id: null, edition },
    { edition_id: '200', edition },
    { edition_id: edition.id, edition: undefined },
    { edition_id: edition.id, edition: { ...edition, pages: '320' } },
    { edition_id: edition.id, edition: { ...edition, release_date: 'invalid' } }
  ]) await assert.rejects(editionLibrary(invalid));
});

void test('library uses authenticated user scoping, keyset pagination, and keeps fetching short pages', async () => {
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  const responses = [{ me: [{ id: 7 }] }, { user_books: [row] }, { books: [catalog] }, { user_books: [] }];
  const http: Http = async request => {
    assert.equal(request.headers.Authorization, 'Bearer token');
    requests.push(JSON.parse(request.body!) as (typeof requests)[number]);
    return { status: 200, json: { data: responses.shift() } };
  };
  const result = await new HardcoverClient(http, 'Bearer token', async () => {}).library();
  assert.equal(result.userId, 7); assert.equal(result.books[0].rating, 4.5);
  assert.equal(requests[1].variables.user, 7); assert.equal(requests[3].variables.after, 10);
  assert.match(requests[1].query, /user_id: \{_eq: \$user\}/);
  assert.match(requests[1].query, /\bdate_added\b/);
  assert.doesNotMatch(requests[1].query, /review_markdown|review_raw|review_slate/);
  assert.equal(result.books[0].review, undefined);
  assert.equal(result.books[0].dateAdded, '2026-10-01');
});

void test('opted-in review fields come from the authenticated library and incomplete review responses fail closed', async () => {
  for (const complete of [true, false]) {
    const responses = [{ me: [{ id: 7 }] }, { user_books: [{ ...row, has_review: true,
      ...(complete && { review_markdown: 'My review' }) }] }, { books: [catalog] }, { user_books: [] }];
    const client = new HardcoverClient(async request => {
      const { query } = JSON.parse(request.body ?? '') as { query: string };
      if (query.startsWith('query Library')) assert.match(query, /has_review review_markdown/);
      assert.doesNotMatch(query, /mutation/);
      return { status: 200, json: { data: responses.shift() } };
    }, 'token', async () => {});
    if (complete) assert.deepEqual((await client.library(text => text)).books[0].review, { markdown: 'My review', hasReview: true });
    else await assert.rejects(client.library(text => text), /incomplete review data/);
  }
});

void test('legacy review fields restore import when Hardcover has no Markdown', async () => {
  const slate = [{ children: [{ text: 'First ' }, { text: 'paragraph.' }] }, { children: [{ text: 'Second paragraph.' }] }];
  const legacy = [
    { review_markdown: 'Preferred', review_raw: 'Old copy' },
    { review_markdown: null, review_raw: 'Legacy text' },
    { review_markdown: ' ', review: '<p>Legacy <em>HTML</em></p>' },
    { review_markdown: null, review_slate: slate },
    { review_markdown: null, review_raw: JSON.stringify(slate) },
    { review_markdown: null, review_raw: '{"unexpected":true}', review: 'Readable fallback' },
    { review_markdown: null, review_slate: [] }
  ];
  const rows = legacy.map((review, i) => ({ ...row, id: 10 + i, book_id: 20 + i,
    user_book_reads: row.user_book_reads.map(read => ({ ...read, user_book_id: 10 + i })), has_review: true, ...review }));
  const responses = [{ me: [{ id: 7 }] }, { user_books: rows },
    { books: rows.map(entry => ({ ...catalog, id: entry.book_id })) }, { user_books: [] }];
  const client = new HardcoverClient(async request => {
    const { query } = JSON.parse(request.body ?? '') as { query: string };
    if (query.startsWith('query Library')) assert.match(query, /review_markdown review_raw review review_slate/);
    return { status: 200, json: { data: responses.shift() } };
  }, 'token', async () => {});
  const { books } = await client.library(html => {
    assert.equal(html, '<p>Legacy <em>HTML</em></p>');
    return 'Legacy *HTML*';
  });
  assert.deepEqual(books.map(book => book.review?.markdown), [
    'Preferred', 'Legacy text', 'Legacy *HTML*', 'First paragraph.\n\nSecond paragraph.',
    'First paragraph.\n\nSecond paragraph.', 'Readable fallback', null
  ]);
  assert.equal(books.at(-1)?.review?.hasReview, true);
});
void test('partial GraphQL data and HTTP authentication failures are never accepted as a library', async () => {
  for (const response of [{ status: 200, json: { data: { me: [{ id: 7 }] }, errors: [{ message: 'partial' }] } }, { status: 401, json: {} }, { status: 429, json: {} }]) {
    await assert.rejects(new HardcoverClient(async () => response, 'token', async () => {}).library());
  }
});
void test('missing book metadata rejects the entire snapshot before note planning', async () => {
  const responses = [{ me: [{ id: 7 }] }, { user_books: [row] }, { books: [] }];
  await assert.rejects(new HardcoverClient(async () => ({ status: 200, json: { data: responses.shift() } }), 'token', async () => {}).library(), /missing book metadata/);
});
void test('catalog metadata updates linked notes and genres use only Hardcover’s Genre category', async () => {
  const enriched = {
    ...catalog,
    subtitle: 'A subtitle',
    description: 'First paragraph.\n\nSecond paragraph.',
    pages: 312,
    release_date: '2024-03-04',
    release_year: 2024,
    cached_image: { url: 'https://images.example.test/cover.jpg' },
    cached_tags: {
      Genre: [{ tag: 'Mystery' }, { tag: 'Fantasy' }, { tag: ' Mystery ' }, { tag: null }],
      Mood: [{ tag: 'Dark' }]
    }
  };
  const responses = [
    { me: [{ id: 7 }] }, { user_books: [row, { ...row, id: 11, book_id: 21, user_book_reads: row.user_book_reads.map(read => ({ ...read, user_book_id: 11 })), date_added: null }] },
    { books: [enriched, { ...catalog, id: 21, slug: 'other', cached_image: { url: 'javascript:alert(1)' }, cached_tags: {} }] },
    { user_books: [] }
  ];
  const { books } = await new HardcoverClient(async () => ({
    status: 200, json: { data: responses.shift() }
  }), 'token', async () => {}).library();
  const properties = bookProperties(books[0], DEFAULT_FIELDS);
  assert.deepEqual(properties.hardcover_genres, ['Fantasy', 'Mystery']);
  assert.equal(properties.hardcover_cover_url, enriched.cached_image.url);
  assert.equal(properties.hardcover_description, enriched.description);
  assert.equal(properties.hardcover_pages, 312);
  assert.equal(properties.hardcover_subtitle, 'A subtitle');
  assert.equal(properties.hardcover_release_date, '2024-03-04');
  assert.equal(properties.hardcover_release_year, 2024);
  assert.equal(properties.hardcover_date_added, '2026-10-01');
  const missing = bookProperties(books[1], DEFAULT_FIELDS);
  assert.equal(missing.hardcover_date_added, null);
  assert.equal(missing.hardcover_cover_url, null);
  assert.deepEqual(missing.hardcover_genres, []);

  const note = { path: 'My book.md', frontmatter: { hardcover_id: 20, tags: ['my-tag'], description: 'My summary' } };
  const [action] = planSync([books[0]], [note], 'Books');
  assert.equal(action.kind, 'update');
  assert.equal(action.path, note.path);
  const updated = { ...note, frontmatter: { ...note.frontmatter, ...properties } };
  assert.deepEqual(updated.frontmatter.tags, ['my-tag']);
  assert.equal(updated.frontmatter.description, 'My summary');
  assert.equal(planSync([books[0]], [updated], 'Books')[0].kind, 'unchanged');
});
