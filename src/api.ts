import type { Book, BookCatalog } from './core.ts';

export interface HttpResponse { status: number; json: unknown; headers?: Record<string, string> }
export type Http = (request: { url: string; method: string; headers: Record<string, string>; body?: string }) => Promise<HttpResponse>;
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
  constructor(http: Http, token: string | ((rejected?: string) => Promise<string>), pause: (ms: number) => Promise<void> = ms => new Promise(resolve => window.setTimeout(resolve, ms))) {
    this.http = http; this.token = token; this.pause = pause;
  }
  private async query(query: string, variables: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const source = this.token;
    const token = typeof source === 'string' ? source : await source();
    const bodyJson = JSON.stringify({ query, variables });
    let response = await this.request(token, bodyJson);
    if (response.status === 401 && typeof source !== 'string') {
      response = await this.request(await source(token), bodyJson);
    }
    checkStatus(response, 'Hardcover');
    const body = record(response.json);
    // Never accept partial GraphQL data as a complete library.
    if (body.errors !== undefined || body.error !== undefined) throw new Error('Hardcover rejected the query. Check token read permissions and current API schema.');
    return record(body.data);
  }
  private async request(token: string, body: string): Promise<HttpResponse> {
    const delay = 1100 - (Date.now() - this.lastRequest); if (delay > 0) await this.pause(delay);
    this.lastRequest = Date.now();
    const bearer = token.trim().replace(/^Bearer\s+/i, '');
    if (!bearer || /[\r\n]/.test(bearer)) throw new Error('Select a valid Hardcover API secret in settings.');
    return this.http({
      url: 'https://api.hardcover.app/v1/graphql', method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' }, body
    });
  }
  async viewer(): Promise<number> {
    const me = array((await this.query('query Viewer { me { id } }')).me);
    if (me.length !== 1) throw new Error('Hardcover did not identify exactly one signed-in user.');
    return integer(record(me[0]).id);
  }
  async library(): Promise<{ userId: number; books: Book[] }> {
    const userId = await this.viewer(), books: Book[] = [], seen = new Set<number>();
    let after = 0;
    for (let page = 0; page < 1000; page++) {
      const data = await this.query(`query Library($user: Int!, $after: Int!) {
        user_books(where: {user_id: {_eq: $user}, id: {_gt: $after}}, order_by: {id: asc}, limit: 100) {
          id book_id status_id rating starred date_added first_started_reading_date last_read_date
          user_book_reads(order_by: {id: desc}, limit: 1) { progress_pages }
        }
      }`, { user: userId, after });
      const rows = array(data.user_books).map(record); if (!rows.length) return { userId, books };
      const ids = rows.map(row => integer(row.book_id));
      const catalogData = await this.query(`query Catalog($ids: [Int!]!) {
        books(where: {id: {_in: $ids}}, limit: 100) {
          id title slug subtitle description pages release_date release_year
          cached_image cached_tags
          contributions { author { name } }
        }
      }`, { ids });
      const catalog = new Map(array(catalogData.books).map(value => { const b = record(value); return [integer(b.id), b] as const; }));
      for (const row of rows) {
        const rowId = integer(row.id), id = integer(row.book_id), book = catalog.get(id);
        if (rowId <= after || seen.has(id) || !book) throw new Error('Hardcover returned inconsistent pagination or missing book metadata. No notes were changed.');
        after = rowId; seen.add(id);
        if (typeof row.starred !== 'boolean') throw new Error('Hardcover returned an invalid starred flag.');
        const reads = array(row.user_book_reads);
        books.push({ id, title: string(book.title), slug: string(book.slug),
          catalog: bookCatalog(book),
          authors: [...new Set(array(book.contributions).map(c => string(record(record(c).author).name)))],
          status: integer(row.status_id), rating: numberOrNull(row.rating, 5), starred: row.starred,
          dateAdded: date(row.date_added ?? null),
          started: date(row.first_started_reading_date), finished: date(row.last_read_date),
          progressPages: reads.length ? numberOrNull(record(reads[0]).progress_pages, Number.MAX_SAFE_INTEGER) : null
        });
      }
      // Continue even for short pages: servers may cap results below the requested limit.
    }
    throw new Error('Hardcover pagination exceeded the safety limit. No notes were changed.');
  }
}

export interface CloudNote { id: number; title: string; content: string }
export function nextcloudBase(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Use the HTTPS root URL of your Nextcloud server, without credentials or query parameters.');
  return url.href.replace(/\/+$/, '') + '/index.php/apps/notes/api/v1';
}
export class NextcloudClient {
  private readonly base: string;
  private readonly http: Http;
  private readonly authorization: string;
  constructor(http: Http, host: string, authorization: string) { this.http = http; this.authorization = authorization; this.base = nextcloudBase(host); }
  private async get(path: string): Promise<unknown> {
    const response = await this.http({ url: this.base + path, method: 'GET', headers: { Authorization: this.authorization, Accept: 'application/json' } });
    checkStatus(response, 'Nextcloud Notes'); return response.json;
  }
  async list(): Promise<{ id: number; title: string }[]> {
    return array(await this.get('/notes?exclude=content')).map(value => { const note = record(value); return { id: integer(note.id), title: string(note.title) }; });
  }
  async note(id: number): Promise<CloudNote> {
    integer(id);
    const note = record(await this.get(`/notes/${id}`));
    if (note.error === true || integer(note.id) !== id) throw new Error('Nextcloud could not read the requested note.');
    return { id, title: string(note.title), content: string(note.content) };
  }
}
