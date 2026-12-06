import { STATUSES } from './core.ts';
import type { Book, Note, ReadingSession } from './core.ts';
import { writesYaml } from './book-layout.ts';
import type { resolveLayout } from './book-layout.ts';

export const SESSION_FIELDS = ['progressPages', 'started', 'finished'] as const;
export const READING_FIELDS = ['rating', 'status', ...SESSION_FIELDS] as const;
export type ReadingField = typeof READING_FIELDS[number];
export type SessionField = typeof SESSION_FIELDS[number];
export type ReadingValue = number | string | null;
export type ReadingWriteback = Partial<Record<ReadingField, boolean>>;
export const DEFAULT_WRITEBACK = { rating: false, status: false, progressPages: false, started: false, finished: false };
export const READING_MAPPING = { rating: 'hardcover_rating', status: 'hardcover_status',
  progressPages: 'hardcover_progress_pages', started: 'hardcover_started', finished: 'hardcover_finished' } as const;
export const READING_LABELS = { rating: 'rating', status: 'status', progressPages: 'reading progress', started: 'date started', finished: 'date finished' };
export interface SessionIdentity { sessionId: number | null; editionId: number | null }
export interface ReadingBaseline {
  path: string; property: string; entryId: number; value: ReadingValue;
  sessionId?: number | null; editionId?: number | null;
  pending?: { from: ReadingValue; to: ReadingValue };
  resolution?: { local: ReadingValue; remote: ReadingValue; choice: 'local' | 'remote' };
}
export type ReadingBaselines = Record<string, Partial<Record<ReadingField, ReadingBaseline>>>;
export interface ReadingChange {
  field: ReadingField; property: string; local: ReadingValue; remote: ReadingValue;
  value: ReadingValue; direction: 'upload' | 'download' | 'equal' | 'conflict'; reason?: string;
  session?: SessionIdentity; canKeepLocal?: boolean;
  sessionDescription?: string;
}
export interface ReadingPlan { book: Book; changes: ReadingChange[]; blocked?: string }
export function isSessionField(field: ReadingField): field is SessionField { return (SESSION_FIELDS as readonly string[]).includes(field); }
export function sessionIdentity(session?: ReadingSession): SessionIdentity {
  return { sessionId: session?.id ?? null, editionId: session?.editionId ?? null };
}
export function setReadingValue(book: Book, field: ReadingField, value: ReadingValue): void {
  if (field === 'status') book.status = value as number;
  else if (field === 'rating' || field === 'progressPages') book[field] = value as number | null;
  else book[field] = value as string | null;
}
export function readingValue(field: ReadingField, value: unknown): ReadingValue {
  if (field === 'started' || field === 'finished') {
    if (value === null) return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number(value.slice(0, 4)) > 0 && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value) return value;
    throw new Error('Dates must be valid YYYY-MM-DD values, or explicit null to clear them.');
  }
  if (field === 'progressPages') {
    if (value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)) return value;
    throw new Error('Progress must be a whole number of pages at or above zero, or explicit null to clear it.');
  }
  if (field === 'rating') {
    if (value === null) return null;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 5) return value;
    throw new Error('Rating must be a number from 0 to 5, or explicit null to clear it.');
  }
  const entry = Object.entries(STATUSES).find(([, label]) => label === value);
  if (entry) return Number(entry[0]);
  throw new Error('Status must be to-read, currently-reading, read, paused, did-not-finish, or ignored.');
}
export function readingLabel(field: ReadingField, value: ReadingValue): string {
  return field === 'status' ? (STATUSES[Number(value)] ?? String(value)) : value === null ? (field === 'rating' ? 'unrated' : 'empty') : String(value);
}
export function sessionWriteIssue(session: ReadingSession | undefined, changes: Partial<Record<SessionField, ReadingValue>>): string | undefined {
  if (!session) return 'No reading session exists. Start a reading session in Hardcover or sync Currently Reading status first.';
  const started = Object.hasOwn(changes, 'started') ? changes.started : session.started;
  const finished = Object.hasOwn(changes, 'finished') ? changes.finished : session.finished;
  if (started && finished && started > finished) return 'Date started must not be later than date finished.';
  if (Object.hasOwn(changes, 'progressPages')) {
    if (!session.editionId || ![1, 4].includes(session.format ?? 0)) return 'Page progress requires a physical or ebook edition on this reading session; audiobook time is not supported.';
    if (!started || (session.finished !== null && finished !== null)) return 'Progress requires an open reading session. Reopen this session explicitly by clearing date finished, or start a reread in Hardcover.';
    if (typeof changes.progressPages === 'number' && session.pages !== null && session.pages > 0 && changes.progressPages > session.pages)
      return 'Progress exceeds this reading session edition’s page count.';
  }
}

// @lat: [[lat.md/sync#Reading integration#Bidirectional reading fields]]
export function planReadingSync(book: Book, note: Note | undefined, layout: ReturnType<typeof resolveLayout>,
  enabled: ReadingWriteback, baselines: Partial<Record<ReadingField, ReadingBaseline>> = {}): ReadingPlan {
  const effective = { ...book }, changes: ReadingChange[] = [];
  if (book.sessionIssue) return { book, changes, blocked: book.sessionIssue };
  for (const field of READING_FIELDS) {
    if (enabled[field] !== true) continue;
    const mapping = layout.find(entry => entry.field === READING_MAPPING[field]);
    if (!mapping || !writesYaml(mapping.placement)) return { book, changes: [], blocked: `Bidirectional ${READING_LABELS[field]} requires YAML placement.` };
    const sessionField = isSessionField(field), session = sessionField ? sessionIdentity(book.readingSession) : undefined;
    const sessionDescription = sessionField ? `Session ${session!.sessionId ?? 'none'}, edition ${session!.editionId ?? 'none'}; started ${book.readingSession?.started ?? 'empty'}, finished ${book.readingSession?.finished ?? 'empty'}.` : undefined;
    const remote = sessionField ? book.readingSession?.[field] ?? null : book[field];
    setReadingValue(effective, field, remote);
    if (!note) continue;
    const stored = baselines[field];
    const baseline = stored?.path === note.path && stored.property === mapping.name && stored.entryId === book.entryId ? stored : undefined;
    const sessionChanged = sessionField && baseline !== undefined &&
      (baseline.sessionId !== session!.sessionId || baseline.editionId !== session!.editionId);
    if (!Object.hasOwn(note.frontmatter, mapping.name)) {
      if (baseline) return { book, changes: [], blocked: `Missing ${mapping.name}. Restore the property; use explicit null to clear a value.` };
      if (sessionField && book.sessionIssue) return { book, changes: [], blocked: book.sessionIssue };
      changes.push({ field, property: mapping.name, local: remote, remote, value: remote, direction: 'download', session, sessionDescription });
      continue;
    }
    let local: ReadingValue;
    try { local = readingValue(field, note.frontmatter[mapping.name]); }
    catch (error) { return { book, changes: [], blocked: (error as Error).message }; }
    let direction: ReadingChange['direction'] = 'equal', reason: string | undefined;
    let canKeepLocal = true;
    const resolution = !sessionChanged ? baseline?.resolution : undefined;
    if (sessionField && book.sessionIssue) return { book, changes: [], blocked: book.sessionIssue };
    if (local !== remote) {
      if (sessionField && !book.readingSession) {
        direction = 'conflict'; canKeepLocal = false; reason = sessionWriteIssue(undefined, {});
      } else if (sessionChanged && (local !== baseline.value || baseline.pending || baseline.resolution)) {
        direction = 'conflict'; reason = 'The reading session or its edition changed. Keep Obsidian applies this value to the session shown here; choose again.';
      } else if (sessionChanged) {
        direction = 'download';
      } else if (resolution) {
        if (resolution.local === local && resolution.remote === remote) direction = resolution.choice === 'local' ? 'upload' : 'download';
        else { direction = 'conflict'; reason = 'A value changed after the conflict choice. Choose again.'; }
      } else if (baseline?.pending && remote !== baseline.pending.to) {
        direction = 'conflict'; reason = 'A previous upload could not be confirmed. Choose which value to keep before retrying.';
      } else {
        const previous = baseline?.pending ? baseline.pending.to : baseline?.value;
        if (previous === undefined) { direction = 'conflict'; reason = 'No shared baseline exists. Choose which value to keep.'; }
        else if (local === previous) direction = 'download';
        else if (remote === previous) direction = 'upload';
        else { direction = 'conflict'; reason = 'Both Obsidian and Hardcover changed since the last sync.'; }
      }
    }
    const value = direction === 'upload' || direction === 'conflict' ? local : remote;
    setReadingValue(effective, field, value);
    changes.push({ field, property: mapping.name, local, remote, value, direction, reason, session, sessionDescription, canKeepLocal });
  }
  const sessionChanges = changes.filter(change => isSessionField(change.field) &&
    (change.direction === 'upload' || change.direction === 'conflict'));
  const issue = sessionChanges.length ? sessionWriteIssue(book.readingSession, Object.fromEntries(sessionChanges.map(change => [change.field, change.value]))) : undefined;
  if (issue) for (const change of sessionChanges) {
    change.direction = 'conflict'; change.reason = issue; change.canKeepLocal = false;
  }
  return { book: effective, changes };
}
