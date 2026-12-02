import type { Book } from './core.ts';

export type CatalogBook = Pick<Book, 'id' | 'title' | 'slug' | 'authors' | 'catalog'>;
interface CatalogEntry { fetchedAt: number; book: CatalogBook }
export interface CatalogCacheData {
  version: 1;
  userId: number;
  entries: Record<string, CatalogEntry>;
}
export const CATALOG_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function text(value: unknown): value is string | null { return value === null || typeof value === 'string'; }
function number(value: unknown): value is number | null { return value === null || Number.isSafeInteger(value); }
function strings(value: unknown): value is string[] { return Array.isArray(value) && value.every(item => typeof item === 'string'); }

function cachedBook(value: unknown, id: number): CatalogBook | undefined {
  const book = object(value), catalog = object(book?.catalog);
  if (!book || !catalog || book.id !== id || typeof book.title !== 'string' || typeof book.slug !== 'string' || !strings(book.authors) ||
    !text(catalog.subtitle) || !text(catalog.description) || !number(catalog.pages) || !number(catalog.releaseYear) ||
    !text(catalog.releaseDate) || (catalog.releaseDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(catalog.releaseDate)) ||
    !text(catalog.coverUrl) || !strings(catalog.genres)) return;
  if (catalog.coverUrl !== null) {
    try { if (new URL(catalog.coverUrl).protocol !== 'https:') return; } catch { return; }
  }
  // Select only catalog fields, even if the stored object contains personal records.
  return { id, title: book.title, slug: book.slug, authors: [...book.authors], catalog: {
    subtitle: catalog.subtitle, description: catalog.description, pages: catalog.pages,
    releaseDate: catalog.releaseDate, releaseYear: catalog.releaseYear, coverUrl: catalog.coverUrl, genres: [...catalog.genres]
  } };
}

// @lat: [[sync#Catalog caching]]
export class CatalogCache {
  private readonly userId: number;
  private readonly stored?: Record<string, unknown>;
  private readonly entries: Record<string, CatalogEntry> = {};
  private readonly now: () => number;

  constructor(userId: number, stored?: unknown, refresh = false, now = Date.now) {
    this.userId = userId; this.now = now;
    const data = object(stored);
    if (!refresh && data?.version === 1 && data.userId === userId) this.stored = object(data.entries);
  }

  get(id: number): CatalogBook | undefined {
    const entry = object(this.stored?.[String(id)]), time = this.now();
    if (!entry || typeof entry.fetchedAt !== 'number' || !Number.isFinite(entry.fetchedAt) ||
      entry.fetchedAt < 0 || entry.fetchedAt > time || time - entry.fetchedAt >= CATALOG_CACHE_MAX_AGE_MS) return;
    const book = cachedBook(entry.book, id);
    if (!book) return;
    this.entries[String(id)] = { fetchedAt: entry.fetchedAt, book: structuredClone(book) };
    return book;
  }

  put(book: CatalogBook): void {
    const catalog = cachedBook(book, book.id);
    if (!catalog) throw new Error('Hardcover returned invalid catalog data. No notes were changed.');
    this.entries[String(book.id)] = { fetchedAt: this.now(), book: catalog };
  }

  snapshot(): CatalogCacheData {
    return { version: 1, userId: this.userId, entries: structuredClone(this.entries) };
  }
}
