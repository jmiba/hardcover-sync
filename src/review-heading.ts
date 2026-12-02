export const DEFAULT_REVIEW_HEADING = 'My review';

export function reviewHeadingKey(text: string): string {
  return text.trim().replace(/[ \t]+/g, ' ').normalize('NFC').toLowerCase();
}

// @lat: [[sync#Review section headings]]
export function reviewHeadingText(value: unknown = DEFAULT_REVIEW_HEADING): string {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) {
    throw new Error('Enter the review section heading on one line, without ##.');
  }
  const text = value.trim().replace(/[ \t]+/g, ' ') || DEFAULT_REVIEW_HEADING;
  if (/^#|[ \t]+#+$/.test(text)) throw new Error('Enter the review section heading text without ##.');
  if (['my notes', 'hardcover book info'].includes(reviewHeadingKey(text))) {
    throw new Error('Choose a review heading different from My notes and Hardcover book info.');
  }
  return text;
}

export function reviewHeadingNames(value: string): string[] {
  const names = [reviewHeadingText(value), DEFAULT_REVIEW_HEADING, 'Review'];
  return [...new Map(names.map(name => [reviewHeadingKey(name), name])).values()];
}
