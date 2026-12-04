import type { Book, BookCatalog } from './core.ts';
import type { SyncPerformance } from './performance.ts';
import { CatalogCache } from './catalog-cache.ts';
import type { CatalogBook, CatalogCacheData } from './catalog-cache.ts';

export interface HttpResponse { status: number; json: unknown; headers?: Record<string, string> }
export type Http = (request: { url: string; method: string; headers: Record<string, string>; body?: string }) => Promise<HttpResponse>;
export interface ReviewTarget {
  entryId: number;
  bookId: number;
  title: string;
  slug: string;
  markdown: string | null;
  legacyReview: string | null;
  spoilers: boolean;
  visibility: number;
}

export function sameReviewText(actual: unknown, expected: string): boolean {
  const normalize = (text: string): string => text.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
  return typeof actual === 'string' && normalize(actual) === normalize(expected);
}

export async function reviewResponseWithin<T>(operation: Promise<T>): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error('Hardcover did not respond in time.')), 15000);
    })]);
  } finally { window.clearTimeout(timer); }
}
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The server returned an invalid object.');
  return value as Record<string, unknown>;
}
function array(value: unknown): unknown[] { if (!Array.isArray(value)) throw new Error('The server returned an invalid list.'); return value; }
function integer(value: unknown): number { if (!Number.isSafeInteger(value) || Number(value) < 1) throw new Error('The server returned an invalid ID.'); return Number(value); }
function string(value: unknown): string { if (typeof value !== 'string') throw new Error('The server returned an invalid string.'); return value; }
function optionalText(value: unknown): string | null {
  return value == null ? null : string(value);
}
function slateReview(value: unknown, depth = 0): string {
  if (depth > 32) return '';
  if (Array.isArray(value)) return value.map(node => slateReview(node, depth + 1)).filter(Boolean).join('\n\n');
  const node = jsonObject(value);
  if (typeof node?.text === 'string') return node.text;
  if (!Array.isArray(node?.children)) return '';
  const children: unknown[] = node.children;
  const isDocument = children.some(child => Array.isArray(jsonObject(child)?.children));
  return children.map(child => slateReview(child, depth + 1)).join(isDocument ? '\n\n' : '');
}

function importedReviewMarkdown(row: Record<string, unknown>, convertHtml: (html: string) => string): string | null {
  const markdown = optionalText(row.review_markdown);
  if (markdown?.trim()) return markdown;
  for (const field of [row.review_raw, row.review]) {
    const text = optionalText(field);
    if (!text?.trim()) continue;
    const first = text.trimStart()[0];
    if (first === '[' || first === '{') {
      try {
        const parsed: unknown = JSON.parse(text);
        const formatted = slateReview(parsed);
        if (formatted.trim()) return formatted;
        if (typeof parsed === 'object' && parsed !== null) continue;
      } catch { /* The review is ordinary text or Markdown. */ }
    }
    if (!/<\/?[a-z][a-z\d-]*(?:\s[^<>]*)?\s*\/?>/i.test(text)) return text;
    const converted = convertHtml(text);
    if (converted.trim()) return converted;
  }
  return slateReview(row.review_slate).trim() || null;
}
function optionalInt(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('Hardcover returned an invalid catalog number.');
  return value;
}
function jsonObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  return value as Record<string, unknown>;
}
function coverUrl(value: unknown): string | null {
  const url = jsonObject(value)?.url;
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}
function genres(value: unknown): string[] {
  const entries = jsonObject(value)?.Genre;
  if (!Array.isArray(entries)) return [];
  const names = new Set<string>();
  for (const entry of entries) {
    const tag = jsonObject(entry)?.tag;
    if (typeof tag === 'string' && tag.trim()) names.add(tag.trim());
  }
  return [...names].sort();
}
function bookCatalog(book: Record<string, unknown>): BookCatalog {
  return {
    subtitle: optionalText(book.subtitle),
    description: optionalText(book.description),
    pages: optionalInt(book.pages),
    releaseDate: date(book.release_date ?? null),
    releaseYear: optionalInt(book.release_year),
    coverUrl: coverUrl(book.cached_image),
    genres: genres(book.cached_tags)
  };
}

// @lat: [[lat.md/sync#Reading integration#Selected editions]]
function applyEdition(book: CatalogBook, row: Record<string, unknown>): CatalogBook {
  if (row.edition_id === null) {
    if (row.edition !== null) throw new Error('Hardcover returned inconsistent edition data. No notes were changed.');
    return book;
  }
  const id = integer(row.edition_id);
  // A selected edition can be unavailable; retain the book-level fallback.
  if (row.edition === null) return book;
  const edition = record(row.edition);
  if (integer(edition.id) !== id || integer(edition.book_id) !== book.id) {
    throw new Error('Hardcover returned inconsistent edition data. No notes were changed.');
  }
  const title = optionalText(edition.title), subtitle = optionalText(edition.subtitle);
  const authors = [...new Set(array(edition.contributions)
    .map(value => string(record(record(value).author).name)).filter(name => name.trim()))];
  const pages = optionalInt(edition.pages), releaseDate = date(edition.release_date ?? null);
  const releaseYear = optionalInt(edition.release_year) ?? (releaseDate ? Number(releaseDate.slice(0, 4)) : null);
  return {
    ...book,
    title: title?.trim() ? title : book.title,
    authors: authors.length ? authors : book.authors,
    catalog: {
      ...book.catalog,
      subtitle: subtitle?.trim() ? subtitle : book.catalog.subtitle,
      pages: pages !== null && pages > 0 ? pages : book.catalog.pages,
      releaseDate: releaseDate ?? book.catalog.releaseDate,
      releaseYear: releaseYear ?? book.catalog.releaseYear,
      coverUrl: coverUrl(edition.cached_image) ?? book.catalog.coverUrl
    }
  };
}
function date(value: unknown): string | null {
  if (value === null) return null;
  const result = string(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw new Error('The server returned an invalid reading date.');
  return result;
}
function numberOrNull(value: unknown, max: number): number | null {
  if (value === null) return null;
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') throw new Error('The server returned an invalid number.');
  const n = Number(value); if (!Number.isFinite(n) || n < 0 || n > max) throw new Error('The server returned an invalid number.'); return n;
}
export function checkStatus(response: HttpResponse, service: string): void {
  if (response.status === 401 || response.status === 403) throw new Error(`${service}: authentication failed or a required read permission is missing.`);
  if (response.status === 429) throw new Error(`${service}: request limit reached. Wait before syncing again.`);
  if (response.status < 200 || response.status >= 300) throw new Error(`${service}: HTTP ${response.status}.`);
}

// @lat: [[sync#Hardcover API]]
export class HardcoverClient {
  private lastRequest = 0;
  private readonly http: Http;
  private readonly token: string | ((rejected?: string) => Promise<string>);
  private readonly pause: (ms: number) => Promise<void>;
  private readonly performance?: SyncPerformance;
  constructor(http: Http, token: string | ((rejected?: string) => Promise<string>), pause: (ms: number) => Promise<void> = ms => new Promise(resolve => window.setTimeout(resolve, ms)), performance?: SyncPerformance) {
    this.http = http; this.token = token; this.pause = pause; this.performance = performance;
  }
  private async query(query: string, variables: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const source = this.token;
    const token = typeof source === 'string' ? source : await source();
    const bodyJson = JSON.stringify({ query, variables });
    let response = await this.request(token, bodyJson);
    if (response.status === 401 && typeof source !== 'string') {
      this.performance?.retry();
      response = await this.request(await source(token), bodyJson);
    }
    checkStatus(response, 'Hardcover');
    const body = record(response.json);
    // Never accept partial GraphQL data as a complete library.
    if (body.errors !== undefined || body.error !== undefined) throw new Error('Hardcover rejected the query. Check token read permissions and current API schema.');
    return record(body.data);
  }
  private async request(token: string, body: string, beforeSend?: () => void): Promise<HttpResponse> {
    const delay = 1100 - (Date.now() - this.lastRequest);
    if (delay > 0) {
      if (this.performance) await this.performance.pace(() => this.pause(delay));
      else await this.pause(delay);
    }
    this.lastRequest = Date.now();
    const bearer = token.trim().replace(/^Bearer\s+/i, '');
    if (!bearer || /[\r\n]/.test(bearer)) throw new Error('Select a valid Hardcover API secret in settings.');
    beforeSend?.();
    const send = () => this.http({
      url: 'https://api.hardcover.app/v1/graphql', method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body
    });
    const response = this.performance ? this.performance.request(send) : send();
    return beforeSend ? reviewResponseWithin(response) : response;
  }
  async viewer(): Promise<number> {
    const me = array((await this.query('query Viewer { me { id } }')).me);
    if (me.length !== 1) throw new Error('Hardcover did not identify exactly one signed-in user.');
    return integer(record(me[0]).id);
  }
  async reviewTarget(userId: number, draft: { bookId?: number; slug?: string }): Promise<ReviewTarget> {
    const bookFilter = draft.bookId !== undefined ? { book_id: { _eq: draft.bookId } }
      : { book: { slug: { _eq: draft.slug } } };
    if (draft.bookId === undefined && !draft.slug) throw new Error('A Hardcover book ID or URL is required.');
    const data = await this.query(`query ReviewTarget($where: user_books_bool_exp!) {
      user_books(where: $where, limit: 2) {
        id user_id book_id has_review review_markdown review_raw review review_has_spoilers privacy_setting_id
        book { title slug }
      }
    }`, { where: { user_id: { _eq: userId }, ...bookFilter } });
    const rows = array(data.user_books);
    if (rows.length === 0) throw new Error('This book is not in the signed-in Hardcover library. Check its link or add it in Hardcover first.');
    if (rows.length !== 1) throw new Error('More than one Hardcover library entry matches this note.');
    const entry = record(rows[0]);
    const book = record(entry.book);
    const bookId = integer(entry.book_id);
    const slug = string(book.slug);
    if (integer(entry.user_id) !== userId || (draft.bookId !== undefined && draft.bookId !== bookId) ||
      (draft.slug !== undefined && draft.slug !== slug)) throw new Error('The book note and Hardcover library entry do not match. Check the ID and URL.');
    const markdown = optionalText(entry.review_markdown);
    const legacyReview = markdown ? null : optionalText(entry.review_raw) || optionalText(entry.review);
    if (typeof entry.review_has_spoilers !== 'boolean' || typeof entry.has_review !== 'boolean' ||
      (entry.has_review && !markdown && !legacyReview)) throw new Error('Hardcover did not provide a readable current review. Check it on Hardcover before replacing it.');
    return { entryId: integer(entry.id), bookId, title: string(book.title), slug, markdown, legacyReview,
      spoilers: entry.review_has_spoilers, visibility: integer(entry.privacy_setting_id) };
  }

  async publishReview(target: ReviewTarget, markdown: string, spoilers: boolean, beforeSend: () => void): Promise<void> {
    if (!markdown.trim()) throw new Error('Enter review text before publishing.');
    const token = typeof this.token === 'string' ? this.token : await this.token();
    const query = `mutation PublishReview($id: Int!, $object: UserBookUpdateInput!) {
      update_user_book(id: $id, object: $object) { id error user_book { id book_id review_markdown review_has_spoilers } }
    }`;
    let response: HttpResponse;
    // A write may have succeeded even if the response is lost. Never retry it automatically.
    const uncertain = new ReviewPublicationUncertain();
    try {
      response = await this.request(token, JSON.stringify({ query, variables: {
        id: target.entryId, object: { review_markdown: markdown, review_has_spoilers: spoilers }
      } }), beforeSend);
    } catch (error) {
      if (error instanceof ReviewCancelled) throw error;
      throw uncertain;
    }
    if (response.status === 401 || response.status === 403) throw new Error('Hardcover denied write access. Check the connection’s library and review permissions.');
    if (response.status !== 200) throw uncertain;
    const body = jsonObject(response.json);
    const result = jsonObject(jsonObject(body?.data)?.update_user_book);
    const entry = jsonObject(result?.user_book);
    if (result?.error || body?.errors !== undefined || body?.error !== undefined ||
      (result?.id != null && result.id !== target.entryId) || entry?.id !== target.entryId ||
      entry.book_id !== target.bookId || !sameReviewText(entry.review_markdown, markdown) ||
      entry.review_has_spoilers !== spoilers) throw uncertain;
  }

  async library(convertReviewHtml?: (html: string) => string, options: { catalogCache?: unknown; refreshCatalog?: boolean } = {}): Promise<{ userId: number; books: Book[]; catalogCache: CatalogCacheData }> {
    this.performance?.stage('account');
    const userId = await this.viewer(), books: Book[] = [], seen = new Set<number>();
    const cache = new CatalogCache(userId, options.catalogCache, options.refreshCatalog);
    let after = 0;
    for (let page = 0; page < 1000; page++) {
      this.performance?.stage('library');
      const data = await this.query(`query Library($user: Int!, $after: Int!) {
        user_books(where: {user_id: {_eq: $user}, id: {_gt: $after}}, order_by: {id: asc}, limit: 100) {
          id book_id status_id rating starred date_added first_started_reading_date last_read_date
          edition_id
          edition {
            id book_id title subtitle pages release_date release_year cached_image
            contributions { author { name } }
          }
          ${convertReviewHtml ? 'has_review review_markdown review_raw review review_slate' : ''}
          user_book_reads(order_by: {id: desc}, limit: 1) { progress_pages }
        }
      }`, { user: userId, after });
      const rows = array(data.user_books).map(record); if (!rows.length) return { userId, books, catalogCache: cache.snapshot() };
      const ids = rows.map(row => integer(row.book_id));
      this.performance?.stage('catalog');
      const catalog = new Map<number, CatalogBook>();
      const missing: number[] = [];
      for (const id of ids) {
        const book = cache.get(id);
        if (book) {
          catalog.set(id, book);
          if (this.performance) this.performance.counts.catalogHits++;
        } else {
          missing.push(id);
          if (this.performance) this.performance.counts.catalogMisses++;
        }
      }
      if (missing.length) {
        const catalogData = await this.query(`query Catalog($ids: [Int!]!) {
        books(where: {id: {_in: $ids}}, limit: 100) {
          id title slug subtitle description pages release_date release_year
          cached_image cached_tags
          contributions { author { name } }
        }
        }`, { ids: missing });
        for (const value of array(catalogData.books)) {
          const b = record(value), id = integer(b.id);
          if (!missing.includes(id) || catalog.has(id)) throw new Error('Hardcover returned inconsistent catalog data. No notes were changed.');
          const book: CatalogBook = { id, title: string(b.title), slug: string(b.slug), catalog: bookCatalog(b),
            authors: [...new Set(array(b.contributions).map(c => string(record(record(c).author).name)))] };
          catalog.set(id, book); cache.put(book);
        }
      }
      for (const row of rows) {
        const rowId = integer(row.id), id = integer(row.book_id), book = catalog.get(id);
        if (rowId <= after || seen.has(id) || !book) throw new Error('Hardcover returned inconsistent pagination or missing book metadata. No notes were changed.');
        after = rowId; seen.add(id);
        if (typeof row.starred !== 'boolean') throw new Error('Hardcover returned an invalid starred flag.');
        if (convertReviewHtml && (typeof row.has_review !== 'boolean' ||
          (row.review_markdown !== null && typeof row.review_markdown !== 'string'))) {
          throw new Error('Hardcover returned incomplete review data. No notes were changed.');
        }
        const reads = array(row.user_book_reads);
        books.push({ ...applyEdition(book, row),
          status: integer(row.status_id), rating: numberOrNull(row.rating, 5), starred: row.starred,
          dateAdded: date(row.date_added ?? null),
          started: date(row.first_started_reading_date), finished: date(row.last_read_date),
          progressPages: reads.length ? numberOrNull(record(reads[0]).progress_pages, Number.MAX_SAFE_INTEGER) : null,
          ...(convertReviewHtml && { review: { markdown: importedReviewMarkdown(row, convertReviewHtml), hasReview: row.has_review === true } })
        });
        if (this.performance) this.performance.counts.books++;
      }
      // Continue even for short pages: servers may cap results below the requested limit.
    }
    throw new Error('Hardcover pagination exceeded the safety limit. No notes were changed.');
  }
}

export class ReviewCancelled extends Error {}

export class ReviewPublicationUncertain extends Error {
  constructor() { super('Could not confirm publication. Open a new preview to check Hardcover before trying again.'); }
}
