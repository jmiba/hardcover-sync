import { DEFAULT_FIELDS, bookProperties, sameProperties } from './core.ts';
import type { Action, Book, Fields, Frontmatter, Note } from './core.ts';
import { DEFAULT_REVIEW_HEADING, reviewHeadingText } from './review-heading.ts';

export const BOOK_FIELDS = {
  hardcover_title: 'Title',
  hardcover_subtitle: 'Subtitle',
  hardcover_authors: 'Authors',
  hardcover_cover_url: 'Cover image',
  hardcover_genres: 'Genres',
  hardcover_description: 'Description',
  hardcover_pages: 'Pages',
  hardcover_release_date: 'Publication date',
  hardcover_release_year: 'Publication year',
  hardcover_url: 'Hardcover URL',
  hardcover_status: 'Reading status',
  hardcover_rating: 'Rating',
  hardcover_starred: 'Starred',
  hardcover_date_added: 'Date added to library',
  hardcover_started: 'Date started',
  hardcover_finished: 'Date finished',
  hardcover_progress_pages: 'Progress in pages'
} as const;

export type BookField = keyof typeof BOOK_FIELDS;
export type Placement = 'yaml' | 'body' | 'both' | 'off';
export type LayoutSettings = Partial<Record<BookField, { placement: Placement; name?: string }>>;
export const DEFAULT_METADATA_LAYOUT: LayoutSettings = {
  hardcover_subtitle: { placement: 'off' },
  hardcover_starred: { placement: 'off' },
  hardcover_authors: { placement: 'both' },
  hardcover_cover_url: { placement: 'both' },
  hardcover_description: { placement: 'body' },
  hardcover_genres: { placement: 'both' }
};
export type ManagedKeys = Record<string, string[]>;
export function writesYaml(placement: Placement): boolean {
  return placement === 'yaml' || placement === 'both';
}
const fieldKeys = Object.keys(BOOK_FIELDS) as BookField[];
const START = '<!-- hardcover-sync:book-info:start -->';
const END = '<!-- hardcover-sync:book-info:end -->';
export const BOOK_INFO_PLACEHOLDER = '<!-- hardcover-sync:book-info -->';

export function legacyProperty(field: BookField, fields: Fields): string {
  switch (field) {
    case 'hardcover_url': return fields.url;
    case 'hardcover_status': return fields.status;
    case 'hardcover_rating': return fields.rating;
    case 'hardcover_starred': return fields.starred;
    default: return field;
  }
}

export function resolveLayout(settings: LayoutSettings, fields: Fields) {
  const names = new Set([fields.id.toLowerCase()]);
  return fieldKeys.map(field => {
    const placement = settings[field]?.placement ?? 'yaml';
    const name = settings[field]?.name?.trim() || legacyProperty(field, fields);
    if (writesYaml(placement)) {
      const normalized = name.toLowerCase();
      const reserved = ['constructor', 'prototype', '__proto__', 'nextcloud_note_id', 'hardcover_id'];
      if (/[:\r\n]/.test(name) || reserved.includes(normalized) || names.has(normalized) ||
        (normalized === fields.url.toLowerCase() && field !== 'hardcover_url') ||
        (fieldKeys.some(key => key === normalized) && normalized !== field)) {
        throw new Error('Choose a unique YAML property name for ' + BOOK_FIELDS[field] + '.');
      }
      names.add(normalized);
    }
    return { field, placement, name };
  });
}

type Layout = ReturnType<typeof resolveLayout>;
export type SlotField = BookField | 'hardcover_id';
export function bookFieldPlaceholder(field: SlotField): string {
  if (field !== 'hardcover_id' && !Object.hasOwn(BOOK_FIELDS, field)) {
    throw new Error('Unknown Hardcover field placeholder: ' + field);
  }
  return '<!-- hardcover-sync:field ' + field + ' -->';
}
export interface BookOutput {
  properties: Frontmatter;
  fields: Record<SlotField, string>;
  bodyFields: BookField[];
}

function escapeMarkdown(value: string): string {
  return value.replace(/[\\\u0060*_{}[\]()#+.!|~\-=<>]/g, '\\$&')
    // Keep ordinary ampersands readable; literal entity-like text must not be decoded.
    .replace(/&(?=[A-Za-z][A-Za-z0-9]*;)/g, '\\&');
}

function renderField(field: SlotField, value: unknown): string {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return '';
  if (field === 'hardcover_cover_url') {
    return typeof value === 'string' && /^https:\/\//.test(value)
      ? '![Book cover](<' + value.replace(/</g, '%3C').replace(/>/g, '%3E') + '>)'
      : '';
  }
  const text = Array.isArray(value) ? value.join(', ')
    : typeof value === 'boolean' ? (value ? 'Yes' : 'No')
    : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return escapeMarkdown(field === 'hardcover_description' ? text : text.replace(/\r?\n/g, ' '));
}

// @lat: [[sync#Built-in book template]]
export function defaultBookTemplate(book: Book, reviewHeading = DEFAULT_REVIEW_HEADING): string {
  const title = '# ' + renderField('hardcover_title', book.title);
  const subtitle = book.catalog.subtitle ? '\n\n## ' + renderField('hardcover_subtitle', book.catalog.subtitle) : '';
  return title + subtitle + '\n\n' + [
    bookFieldPlaceholder('hardcover_authors'),
    bookFieldPlaceholder('hardcover_cover_url'),
    '## HardCover book info',
    bookFieldPlaceholder('hardcover_description'),
    '### Genres',
    bookFieldPlaceholder('hardcover_genres'),
    '## ' + reviewHeadingText(reviewHeading),
    '## My notes'
  ].join('\n\n') + '\n\n';
}

// @lat: [[sync#Metadata layout]]
export function bookOutput(book: Book, fields: Fields, layout: Layout): BookOutput {
  const values = bookProperties(book, DEFAULT_FIELDS);
  const properties: Frontmatter = { [fields.id]: book.id };
  const rendered = Object.fromEntries(
    (['hardcover_id', ...fieldKeys] as const).map(field => [field, renderField(field, values[field])])
  ) as BookOutput['fields'];
  const bodyFields: BookField[] = [];
  for (const { field, placement, name } of layout) {
    if (writesYaml(placement)) {
      properties[name] = values[field];
    }
    if (placement === 'body' || placement === 'both') {
      bodyFields.push(field);
    }
  }
  return { properties, fields: rendered, bodyFields };
}

function mergeBookInfo(body: string, section: string): string {
  const tokens = [...body.matchAll(/^<!-- hardcover-sync:book-info(?::(?:start|end))? -->(?=\r?$)/gm)];
  if (!tokens.length) {
    return section ? body + (body.endsWith('\n') ? '\n' : '\n\n') + START + '\n' + section + '\n' + END + '\n' : body;
  }
  const first = tokens[0];
  const slot = tokens.length === 1 && first[0] === BOOK_INFO_PLACEHOLDER;
  const pair = tokens.length === 2 && first[0] === START && tokens[1][0] === END;
  if (!slot && !pair) throw new Error('Repair the book info markers before syncing this note.');
  const last = tokens[tokens.length - 1];
  const block = section ? START + '\n' + section + '\n' + END : BOOK_INFO_PLACEHOLDER;
  return body.slice(0, first.index) + block + body.slice(last.index + last[0].length);
}

// @lat: [[sync#Field placeholders]]
export function renderBookBody(body: string, output: BookOutput): string {
  const source = mergeBookInfo(body, '');
  const markers = source.matchAll(/^<!-- hardcover-sync:field(?::(start|end))? ([^\r\n]+?) -->(?=\r?$)/gm);
  const placed = new Set<string>();
  const parts: string[] = [];
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const gap = eol + eol;
  let offset = 0;
  let open: { field: string; index: number } | undefined;
  for (const marker of markers) {
    const [token, boundary, field] = marker;
    if (!Object.hasOwn(output.fields, field)) throw new Error('Unknown Hardcover field placeholder: ' + field);
    if (boundary === 'start' && !open) {
      open = { field, index: marker.index };
      continue;
    }
    const start = boundary === 'end' && open?.field === field ? open.index : !boundary && !open ? marker.index : undefined;
    if (start === undefined) throw new Error('Repair the Hardcover field markers for ' + field + '.');
    const value = output.fields[field as SlotField];
    const end = marker.index + token.length;
    let before = source.slice(offset, start).replace(/(?:\r?\n[ \t]*)+$/, '');
    if (offset) before = before.replace(/^(?:[ \t]*\r?\n)+/, '');
    if (offset) parts.push(gap);
    if (before) parts.push(before, gap);
    parts.push('<!-- hardcover-sync:field:start ' + field + ' -->', eol);
    if (value) parts.push(value.replace(/\r?\n/g, eol), eol);
    parts.push('<!-- hardcover-sync:field:end ' + field + ' -->');
    offset = end;
    placed.add(field);
    open = undefined;
  }
  if (open) throw new Error('Missing end marker for Hardcover field ' + open.field + '.');
  const rest = source.slice(offset);
  if (offset && rest.trim()) parts.push(gap, rest.replace(/^(?:[ \t]*\r?\n)+/, ''));
  else parts.push(rest);
  const lines: string[] = [];
  for (const field of output.bodyFields) {
    const value = output.fields[field];
    if (!value || placed.has(field)) continue;
    if (field === 'hardcover_cover_url') lines.push(value);
    else if (field === 'hardcover_description') lines.push('### Description\n\n' + value);
    else lines.push('**' + BOOK_FIELDS[field] + '** · ' + value);
  }
  return mergeBookInfo(parts.join(''), lines.length ? '## Hardcover book info\n\n' + lines.join('\n\n') : '');
}

export function planBookLayout(actions: Action[], notes: Map<string, Note>, fields: Fields, layout: Layout, managed: ManagedKeys) {
  return actions.map(action => {
    const output = bookOutput(action.book, fields, layout);
    const note = notes.get(action.path);
    const previous = managed[String(action.book.id)] ?? fieldKeys.map(field => legacyProperty(field, fields));
    const retired = previous.filter(key => !Object.hasOwn(output.properties, key));
    if (!note || action.kind === 'conflict') return { ...action, output, remove: retired };
    const remove = retired.filter(key => Object.hasOwn(note.frontmatter, key));
    try {
      const body = note.body ?? '';
      const nextBody = renderBookBody(body, output);
      const changed = !sameProperties(note.frontmatter, output.properties) || remove.length > 0 ||
        nextBody !== body;
      return { ...action, output, remove, kind: changed ? 'update' as const : 'unchanged' as const };
    } catch (error) {
      return { ...action, output, remove, kind: 'conflict' as const, reason: (error as Error).message };
    }
  });
}
