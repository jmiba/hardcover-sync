import { parser } from '@lezer/markdown';
import { canonicalUrl, identity } from './core.ts';
import type { Book, Note } from './core.ts';
import { ReviewCancelled, ReviewPublicationUncertain, reviewResponseWithin, sameReviewText } from './api.ts';
import type { HardcoverClient, ReviewTarget } from './api.ts';
import { DEFAULT_REVIEW_HEADING, reviewHeadingKey, reviewHeadingNames, reviewHeadingText } from './review-heading.ts';

function duplicateReview(heading: string): string {
  return `Keep only one top-level review section (${reviewHeadingNames(heading).map(name => `“## ${name}”`).join(' or ')}).`;
}

export function reviewDraft(note: Note, idKey: string, urlKeys: string[], heading = DEFAULT_REVIEW_HEADING): {
  bookId?: number; slug?: string; markdown: string;
} {
  const link = reviewIdentity(note, idKey, urlKeys);
  const markdown = reviewSection(note.body ?? '', heading)?.markdown;
  if (!markdown?.trim()) throw new Error(`Add text under “## ${reviewHeadingText(heading)}” before publishing.`);
  return { ...link, markdown };
}

export function reviewIdentity(note: Note, idKey: string, urlKeys: string[]): { bookId?: number; slug?: string } {
  if (note.invalidFrontmatter !== undefined) throw new Error('Fix the book note’s invalid properties before publishing.');
  const rawId = note.frontmatter[idKey];
  const bookId = rawId == null || rawId === '' ? undefined : identity(rawId);
  if (rawId != null && rawId !== '' && !bookId) throw new Error('The Hardcover book ID is invalid.');
  const urls = new Set<string>();
  for (const key of urlKeys) {
    const raw = note.frontmatter[key];
    if (raw == null || raw === '') continue;
    const url = canonicalUrl(raw);
    if (!url) throw new Error('The Hardcover book URL is invalid.');
    urls.add(url);
  }
  if (urls.size > 1) throw new Error('The Hardcover book URLs disagree.');
  const url = urls.values().next().value;
  const slug = url && decodeURIComponent(url.slice('https://hardcover.app/books/'.length));
  if (!bookId && !slug) throw new Error('Add a Hardcover book ID or URL to this note before publishing.');

  return { bookId, slug };
}

function reviewSection(body: string, configuredHeading: string): { start: number; end: number; markdown: string } | undefined {
  const names = new Set(reviewHeadingNames(configuredHeading).map(reviewHeadingKey));
  let start: number | undefined;
  let end: number | undefined;
  for (let node = parser.parse(body).topNode.firstChild; node; node = node.nextSibling) {
    const heading = body.slice(node.from, node.to).replace(/\r$/, '');
    const text = heading.replace(/^##[ \t]+/, '').replace(/[ \t]+#+[ \t]*$/, '');
    if (node.name === 'ATXHeading2' && names.has(reviewHeadingKey(text))) {
      if (start !== undefined) throw new Error(duplicateReview(configuredHeading));
      start = node.from + heading.length;
    } else if (start !== undefined && end === undefined && /^(?:ATX|Setext)Heading[12]$/.test(node.name)) {
      end = body.lastIndexOf('\n', node.from - 1) + 1;
    }
  }
  if (start === undefined) return;
  end ??= body.length;
  return { start, end, markdown: trimReview(body.slice(start, end)) };
}

function trimReview(markdown: string): string {
  return markdown.replace(/^(?:[ \t]*\r?\n)+|(?:\r?\n[ \t]*)+$/g, '');
}

async function reviewFingerprint(markdown: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(markdown.replace(/\r\n/g, '\n')));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

type ReviewImport = { kind: 'skip' } | { kind: 'conflict'; reason: string }
  | { kind: 'matched'; fingerprint: string } | { kind: 'import'; fingerprint: string; body: string };

// @lat: [[sync#Review import]]
export async function planReviewImport(body: string, remote: NonNullable<Book['review']>, baseline?: string, configuredHeading = DEFAULT_REVIEW_HEADING): Promise<ReviewImport> {
  const heading = reviewHeadingText(configuredHeading);
  const markdown = trimReview(remote.markdown ?? '').replace(/\r\n/g, '\n');
  if (!markdown.trim()) return remote.hasReview
    ? { kind: 'conflict', reason: 'Hardcover reports a review but returned no readable text.' }
    : { kind: 'skip' };
  let section;
  try { section = reviewSection(body, heading); } catch {
    return { kind: 'conflict', reason: duplicateReview(heading) };
  }
  const local = section?.markdown ?? '';
  const fingerprint = await reviewFingerprint(markdown);
  const localFingerprint = await reviewFingerprint(local);
  if (localFingerprint === fingerprint) return { kind: 'matched', fingerprint };
  if (fingerprint === baseline) return { kind: 'skip' }; // The draft changed locally and Hardcover did not.
  if (baseline ? localFingerprint !== baseline : local.trim()) {
    return { kind: 'conflict', reason: 'Kept the local review because it differs from Hardcover.' };
  }
  if (/<!--\s*hardcover-sync:/i.test(markdown)) {
    return { kind: 'conflict', reason: 'The Hardcover review contains a reserved note marker.' };
  }
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const replacement = markdown.replace(/\n/g, eol);
  const next = section
    ? body.slice(0, section.start) + eol.repeat(2) + replacement + eol.repeat(section.end === body.length ? 1 : 2) + body.slice(section.end)
    : body + (body && !body.endsWith(eol.repeat(2)) ? (body.endsWith(eol) ? eol : eol.repeat(2)) : '')
      + `## ${heading}${eol}${eol}${replacement}${eol}`;
  try {
    if (reviewSection(next, heading)?.markdown === replacement) return { kind: 'import', fingerprint, body: next };
  } catch { /* The imported text introduced an additional review heading. */ }
  return { kind: 'conflict', reason: `The Hardcover review cannot fit inside a single “## ${heading}” section.` };
}

export async function confirmReview(
  client: Pick<HardcoverClient, 'viewer' | 'reviewTarget' | 'publishReview'>,
  userId: number, draft: ReturnType<typeof reviewDraft>, previewed: ReviewTarget, spoilers: boolean,
  assertPreviewCurrent: () => void
): Promise<'published' | 'unchanged' | ReviewTarget> {
  assertPreviewCurrent();
  if (await reviewResponseWithin(client.viewer()) !== userId) throw new ReviewCancelled('The Hardcover account changed. Open a new preview.');
  const latest = await reviewResponseWithin(client.reviewTarget(userId, draft));
  assertPreviewCurrent();
  if (JSON.stringify(previewed) !== JSON.stringify(latest)) return latest;
  if (sameReviewText(latest.markdown, draft.markdown) && latest.spoilers === spoilers) return 'unchanged';
  try {
    await client.publishReview(latest, draft.markdown, spoilers, assertPreviewCurrent);
  } catch (error) {
    if (!(error instanceof ReviewPublicationUncertain)) throw error;
    // The mutation may have succeeded. Confirm by reading the same entry once.
    const saved = await reviewResponseWithin(client.reviewTarget(userId, draft)).catch(() => undefined);
    if (saved?.entryId !== latest.entryId || saved.bookId !== latest.bookId ||
      !sameReviewText(saved.markdown, draft.markdown) || saved.spoilers !== spoilers) throw error;
  }
  return 'published';
}
