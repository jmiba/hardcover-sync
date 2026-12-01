import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HardcoverClient } from './api.ts';
import type { Http } from './api.ts';
import { DEFAULT_FIELDS, bookProperties, planSync } from './core.ts';

const row = { id: 10, book_id: 20, status_id: 3, rating: '4.5', starred: true, date_added: '2026-10-01', first_started_reading_date: null, last_read_date: '2026-11-20', user_book_reads: [{ progress_pages: 100 }] };
const catalog = { id: 20, title: 'Physical or digital', slug: 'physical-or-digital', contributions: [{ author: { name: 'Example' } }] };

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
  const rows = legacy.map((review, i) => ({ ...row, id: 10 + i, book_id: 20 + i, has_review: true, ...review }));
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
    { me: [{ id: 7 }] }, { user_books: [row, { ...row, id: 11, book_id: 21, date_added: null }] },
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
