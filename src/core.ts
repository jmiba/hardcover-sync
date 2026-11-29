export const STATUSES: Record<number, string> = {
  1: 'to-read', 2: 'currently-reading', 3: 'read', 4: 'paused', 5: 'did-not-finish', 6: 'ignored'
};
export interface Book {
  id: number; title: string; slug: string; authors: string[];
  status: number; rating: number | null; starred: boolean;
  dateAdded: string | null;
  started: string | null; finished: string | null; progressPages: number | null;
  catalog: BookCatalog;
}
export interface BookCatalog {
  subtitle: string | null;
  description: string | null;
  pages: number | null;
  releaseDate: string | null;
  releaseYear: number | null;
  coverUrl: string | null;
  genres: string[];
}
export type Frontmatter = Record<string, unknown>;
export interface Note { path: string; frontmatter: Frontmatter; body?: string; invalidFrontmatter?: string }
export interface Fields { id: string; url: string; status: string; rating: string; starred: string }
export const DEFAULT_FIELDS: Fields = {
  id: 'hardcover_id', url: 'hardcover_url', status: 'hardcover_status',
  rating: 'hardcover_rating', starred: 'hardcover_starred'
};
const RESERVED_PROPERTIES = new Set([
  'constructor', 'prototype', '__proto__', 'nextcloud_note_id',
  'hardcover_title', 'hardcover_authors', 'hardcover_date_added', 'hardcover_started', 'hardcover_finished',
  'hardcover_progress_pages', 'hardcover_subtitle', 'hardcover_description',
  'hardcover_pages', 'hardcover_release_date', 'hardcover_release_year',
  'hardcover_cover_url', 'hardcover_genres'
]);
export interface Action { kind: 'create' | 'update' | 'unchanged' | 'conflict'; book: Book; path: string; reason?: string }

export function vaultPath(value: string): string {
  const path = value.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  if (!path || path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.split('/').some(p => !p || p.startsWith('.')))
    throw new Error('Choose a vault-relative folder without hidden or parent segments.');
  return path;
}
export function isInFolder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder + '/');
}
export function validateFields(fields: Fields): void {
  const keys: unknown[] = Object.values(fields);
  if (keys.some(k => typeof k !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(k) || RESERVED_PROPERTIES.has(k)) || new Set(keys).size !== keys.length)
    throw new Error('Property names must be unique simple names and must not use reserved metadata names.');
}
export function bookUrl(book: Book): string { return `https://hardcover.app/books/${encodeURIComponent(book.slug)}`; }
export function canonicalUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const u = new URL(value);
    if (u.hostname !== 'hardcover.app' || !['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.port) return;
    const match = /^\/books\/([^/]+)\/?$/.exec(u.pathname);
    return match ? `https://hardcover.app/books/${encodeURIComponent(decodeURIComponent(match[1]))}` : undefined;
  } catch { return; }
}
export function bookProperties(book: Book, fields: Fields): Frontmatter {
  const catalog = book.catalog;
  return {
    [fields.id]: book.id, [fields.url]: bookUrl(book),
    [fields.status]: STATUSES[book.status] ?? `status-${book.status}`,
    [fields.rating]: book.rating, [fields.starred]: book.starred,
    hardcover_title: book.title, hardcover_authors: book.authors,
    hardcover_date_added: book.dateAdded,
    hardcover_started: book.started, hardcover_finished: book.finished,
    hardcover_progress_pages: book.progressPages,
    hardcover_subtitle: catalog.subtitle,
    hardcover_description: catalog.description,
    hardcover_pages: catalog.pages,
    hardcover_release_date: catalog.releaseDate,
    hardcover_release_year: catalog.releaseYear,
    hardcover_cover_url: catalog.coverUrl,
    hardcover_genres: catalog.genres
  };
}
export function sameProperties(fm: Frontmatter, next: Frontmatter): boolean {
  return Object.entries(next).every(([key, value]) => JSON.stringify(fm[key]) === JSON.stringify(value));
}
function identity(value: unknown): number | undefined {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^[1-9]\d*$/.test(String(value))) return;
  const id = Number(value); return Number.isSafeInteger(id) ? id : undefined;
}
function filename(book: Book): string {
  // eslint-disable-next-line no-control-regex -- Vault filenames cannot contain ASCII control characters.
  const title = book.title.replace(/[\u0000-\u001f\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 100) || 'Book';
  return `${title} (${book.id}).md`;
}

// @lat: [[sync#Reading notes]]
export function planSync(books: Book[], notes: Note[], folder: string, fields = DEFAULT_FIELDS, currentUrlKey = fields.url): Action[] {
  validateFields(fields); folder = vaultPath(folder);
  const paths = new Set(notes.map(n => n.path.toLocaleLowerCase()));
  const urlKeys = new Set([fields.url, currentUrlKey]);
  const invalid = notes.filter(note => note.invalidFrontmatter !== undefined);
  return books.map(book => {
    const matches = notes.filter(n => identity(n.frontmatter[fields.id]) === book.id ||
      [...urlKeys].some(key => canonicalUrl(n.frontmatter[key]) === bookUrl(book)));
    const path = `${folder}/${filename(book)}`;
    if (matches.length > 1) return { kind: 'conflict', book, path, reason: 'Multiple notes have this book ID or URL.' };
    if (matches.length === 1) {
      const note = matches[0], fm = note.frontmatter;
      const hasId = fm[fields.id] !== undefined && fm[fields.id] !== null && fm[fields.id] !== '';
      const conflictingUrl = [...urlKeys].some(key => fm[key] != null && fm[key] !== '' && canonicalUrl(fm[key]) !== bookUrl(book));
      if ((hasId && identity(fm[fields.id]) !== book.id) || conflictingUrl)
        return { kind: 'conflict', book, path: note.path, reason: 'The ID and URL disagree, or one is malformed.' };
      return { kind: sameProperties(fm, bookProperties(book, fields)) ? 'unchanged' : 'update', book, path: note.path };
    }
    if (![1, 2, 3].includes(book.status)) return { kind: 'unchanged', book, path: '' };
    if (paths.has(path.toLocaleLowerCase())) return { kind: 'conflict', book, path, reason: 'The destination already exists without a matching book identity.' };
    if (invalid.length) {
      const id = new RegExp('\\b' + book.id + '\\b');
      const urlPart = 'hardcover.app/books/' + encodeURIComponent(book.slug);
      const possibleMatch = invalid.find(note => {
        const yaml = note.invalidFrontmatter ?? '';
        return yaml.includes(urlPart) || (yaml.includes(fields.id) && id.test(yaml));
      });
      if (possibleMatch) return { kind: 'conflict', book, path: possibleMatch.path, reason: 'Fix the invalid YAML before creating a note for this book.' };
    }
    paths.add(path.toLocaleLowerCase());
    return { kind: 'create', book, path };
  });
}
export function textLabel(value: string): string { return value.replace(/[\\`*_[\]<>#|\r\n]/g, ' '); }
export function renderLists(books: Book[]): string {
  let text = '<!-- hardcover-sync:reading-lists -->\n# Reading lists\n\nGenerated from Hardcover. Put personal notes in your book notes.\n';
  for (const [status, title] of [[2, 'Currently reading'], [1, 'To read'], [3, 'Read']] as const) {
    text += `\n## ${title}\n\n`;
    const shelf = books.filter(b => b.status === status).sort((a, b) => a.title.localeCompare(b.title));
    text += shelf.length ? shelf.map(b => `- [${textLabel(b.title)}](${bookUrl(b)})${b.rating === null ? '' : ` · ${b.rating}/5`}${b.starred ? ' · ★' : ''}`).join('\n') + '\n' : '_No books._\n';
  }
  return text;
}

// @lat: [[sync#Highlights]]
export function mergeHighlights(current: string, id: number, content: string): string {
  const start = '<!-- hardcover-sync:highlights:start -->', end = '<!-- hardcover-sync:highlights:end -->';
  if (content.includes(start) || content.includes(end)) throw new Error('The remote note contains reserved sync markers.');
  const a = current.indexOf(start), b = current.indexOf(end);
  if ((a === -1) !== (b === -1) || (a !== -1 && (b < a || current.indexOf(start, a + start.length) !== -1 || current.indexOf(end, b + end.length) !== -1)))
    throw new Error('Highlight markers are damaged or duplicated. Restore the pair before importing.');
  const block = `${start}\n## Kindle highlights\n\nSource: Nextcloud Notes ${id}. This section is refreshed from KOReader exports.\n\n${content.trim()}\n${end}`;
  return a === -1 ? `${current.trimEnd()}\n\n${block}\n` : current.slice(0, a) + block + current.slice(b + end.length);
}

export interface GoodreadsJob { bookId: number; title: string; authors: string[]; shelf: string; rating: number | null; finished: string | null }
export function goodreadsJob(book: Book): GoodreadsJob | undefined {
  const shelf = ({ 1: 'to-read', 2: 'currently-reading', 3: 'read' } as Record<number, string>)[book.status];
  return shelf ? { bookId: book.id, title: book.title, authors: book.authors, shelf, rating: book.rating, finished: book.finished } : undefined;
}
export function updateOutbox(previous: Record<string, string>, pending: GoodreadsJob[], books: Book[]): { baseline: Record<string, string>; pending: GoodreadsJob[] } {
  const baseline: Record<string, string> = {}, jobs = new Map(pending.map(j => [j.bookId, j]));
  const present = new Set(books.map(b => b.id));
  for (const id of jobs.keys()) if (!present.has(id)) jobs.delete(id);
  for (const book of books) {
    const job = goodreadsJob(book);
    if (!job) { jobs.delete(book.id); continue; }
    const fingerprint = JSON.stringify(job); baseline[String(book.id)] = fingerprint;
    if (previous[String(book.id)] !== fingerprint) jobs.set(book.id, job);
  }
  return { baseline, pending: [...jobs.values()] };
}
