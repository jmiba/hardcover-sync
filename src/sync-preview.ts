import { App, Modal } from 'obsidian';
import type { Action } from './core.ts';

const SAMPLE_SIZE = 5;

// @lat: [[lat.md/sync#Reading integration#Sync preview]]
export class SyncPreviewModal extends Modal {
  constructor(app: App, private readonly actions: Action[], private readonly skipped: string[],
    private readonly reviews: string[], private readonly folder: string,
    private readonly identityProperties: string[]) { super(app); }

  onOpen(): void {
    this.setTitle('Sync preview');
    const el = this.contentEl;
    el.createEl('p', { text: 'Preview only: no notes were changed.' });
    el.createEl('p', { text: `New book folder: ${this.folder}` });
    el.createEl('p', { text: `Match existing notes by: ${this.identityProperties.join(', ')}` });
    el.createEl('h3', { text: 'Book metadata' });
    const totals = el.createEl('dl', { cls: 'hardcover-sync-preview-totals' });
    const counts = { create: 0, update: 0, unchanged: 0, conflict: 0 };
    for (const action of this.actions) counts[action.kind]++;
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
    const changes = this.actions.filter(action => action.kind === 'create' || action.kind === 'update');
    this.section(content, 'Planned changes', changes.map(action => `${action.kind}: ${describe(action)}`));
    if (!changes.length) content.createEl('p', { text: 'No creates or metadata updates planned.' });
    if (this.reviews.length) {
      content.createEl('p', { text: 'Review changes are separate from the metadata totals and may affect otherwise unchanged notes.' });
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
