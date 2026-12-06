import { App, Modal } from 'obsidian';
import type { Action } from './core.ts';
import type { ReadingChange } from './reading-sync.ts';

const SAMPLE_SIZE = 5;
export interface ReadingPreviewChange { bookId: number; direction: ReadingChange['direction'] }

// @lat: [[lat.md/sync#Reading integration#Sync preview]]
export class SyncPreviewModal extends Modal {
  constructor(app: App, private readonly actions: Action[], private readonly skipped: string[],
    private readonly reviews: string[], private readonly folder: string,
    private readonly identityProperties: string[], private readonly reading: string[] = [],
    private readonly readingChanges: ReadingPreviewChange[] = []) { super(app); }

  onOpen(): void {
    this.setTitle('Sync preview');
    const el = this.contentEl;
    el.createEl('p', { text: 'Preview only: no notes or Hardcover records were changed.' });
    el.createEl('p', { text: `New book folder: ${this.folder}` });
    el.createEl('p', { text: `Match existing notes by: ${this.identityProperties.join(', ')}` });
    el.createEl('h3', { text: 'Books' });
    el.createEl('p', { text: 'Totals cover metadata and reading fields. Each book is counted once; books with conflicts may still have nonconflicting changes. Review text changes are listed separately.' });
    const totals = el.createEl('dl', { cls: 'hardcover-sync-preview-totals' });
    const counts = { create: 0, update: 0, unchanged: 0, conflict: 0 };
    const fieldConflicts = new Set(this.readingChanges.filter(change => change.direction === 'conflict').map(change => change.bookId));
    const fieldUpdates = new Set(this.readingChanges.filter(change => change.direction === 'upload' || change.direction === 'download').map(change => change.bookId));
    for (const action of this.actions) {
      const kind = action.kind === 'conflict' || fieldConflicts.has(action.book.id) ? 'conflict'
        : action.kind === 'unchanged' && fieldUpdates.has(action.book.id) ? 'update' : action.kind;
      counts[kind]++;
    }
    for (const [kind, label] of [
      ['create', 'Creates'], ['update', 'Updates'], ['unchanged', 'Unchanged'], ['conflict', 'Conflicts']
    ] as const) {
      const item = totals.createDiv();
      item.createEl('dt', { text: label });
      item.createEl('dd', { text: String(counts[kind]) });
    }
    const content = el.createDiv({ cls: 'hardcover-sync-preview' });
    const describe = (action: Action): string => `${action.path} — ${action.reason ?? action.book.title}`;
    this.section(content, 'Conflicts', this.actions.filter(action => action.kind === 'conflict').map(describe));
    if (this.readingChanges.some(change => change.direction !== 'equal')) {
      const uploads = this.readingChanges.filter(change => change.direction === 'upload').length;
      const downloads = this.readingChanges.filter(change => change.direction === 'download').length;
      const conflicts = this.readingChanges.filter(change => change.direction === 'conflict').length;
      content.createEl('p', { text: `Reading fields: ${uploads} to upload, ${downloads} to download; ${conflicts} ${conflicts === 1 ? 'conflict' : 'conflicts'} across ${fieldConflicts.size} ${fieldConflicts.size === 1 ? 'book' : 'books'}.` });
    }
    this.section(content, 'Reading changes and conflicts', this.reading);
    const changes = this.actions.filter(action => action.kind === 'create' || action.kind === 'update');
    this.section(content, 'Planned changes', changes.map(action => `${action.kind}: ${describe(action)}`));
    if (!changes.length && !fieldUpdates.size) content.createEl('p', { text: 'No creates or metadata updates planned.' });
    if (this.reviews.length) {
      content.createEl('p', { text: 'Review changes and issues are separate from the book totals and may affect otherwise unchanged notes.' });
      this.section(content, 'Review changes and issues', this.reviews);
    }
    this.section(content, 'Skipped notes', this.skipped);
    content.createEl('p', { text: `Refresh reading lists: ${this.folder}/Reading lists.md` });
  }

  private section(parent: HTMLElement, title: string, lines: string[]): void {
    if (!lines.length) return;
    parent.createEl('h3', { text: `${title} (${lines.length})` });
    const list = parent.createEl('ul');
    for (const text of lines.slice(0, SAMPLE_SIZE)) list.createEl('li', { text });
    if (lines.length <= SAMPLE_SIZE) return;
    const more = parent.createEl('details');
    more.createEl('summary', { text: `Show remaining ${lines.length - SAMPLE_SIZE} ${title.toLowerCase()}` });
    let rendered = false;
    more.addEventListener('toggle', () => {
      if (!more.open || rendered) return;
      rendered = true;
      const rest = more.createEl('ul');
      for (const text of lines.slice(SAMPLE_SIZE)) rest.createEl('li', { text });
    });
  }

  onClose(): void { this.contentEl.empty(); }
}
