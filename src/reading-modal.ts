import { App, Modal, Notice, Setting } from 'obsidian';
import type { ButtonComponent } from 'obsidian';
import type { ReadingChange } from './reading-sync.ts';
import { READING_LABELS, readingLabel } from './reading-sync.ts';

export interface ReadingConflict { key: string; path: string; entryId: number; change: ReadingChange }
export class ReadingConflictsModal extends Modal {
  private generation = 0;
  constructor(app: App, private readonly conflicts: ReadingConflict[],
    private readonly choose: (conflict: ReadingConflict, choice: 'local' | 'remote') => Promise<void>,
    private readonly issues: string[] = []) { super(app); }
  // @lat: [[lat.md/sync#Reading integration#Conflict dialog lifecycle]]
  onOpen(): void {
    const generation = ++this.generation;
    let remaining = this.conflicts.length;
    this.contentEl.empty();
    this.setTitle('Reading field conflicts');
    this.contentEl.createEl('p', { text: 'Choose a value for each field. Each choice resolves this conflict once, on the next sync, only if both values are still the same. No choice changes Hardcover immediately.' });
    const status = this.contentEl.createEl('p', { text: `${remaining} choices remaining.`, attr: { role: 'status' } });
    const list = this.contentEl.createDiv({ cls: 'hardcover-sync-reading-conflicts' });
    if (this.issues.length) {
      list.createEl('h3', { text: 'Other sync issues' });
      const issues = list.createEl('ul');
      for (const issue of this.issues) issues.createEl('li', { text: issue });
    }
    for (const conflict of this.conflicts) {
      const { change } = conflict;
      const context = change.sessionDescription ? ` ${change.sessionDescription}` : '';
      const description = `Obsidian: ${readingLabel(change.field, change.local)}; Hardcover: ${readingLabel(change.field, change.remote)}.${context} ${change.reason ?? ''}`;
      const row = new Setting(list).setName(`${conflict.path}: ${READING_LABELS[change.field]}`).setDesc(description);
      let chosen = false;
      const buttons: ButtonComponent[] = [];
      for (const [choice, label] of [['local', 'Keep Obsidian'], ['remote', 'Keep Hardcover']] as const) {
        row.addButton(button => {
          buttons.push(button);
          button.setButtonText(label).setDisabled(choice === 'local' && change.canKeepLocal === false).onClick(async () => {
            if (chosen || generation !== this.generation || (choice === 'local' && change.canKeepLocal === false)) return;
            chosen = true;
            buttons.forEach((control): void => { control.setDisabled(true); });
            row.setDesc('Saving your choice…');
            try {
              await this.choose(conflict, choice);
              if (generation !== this.generation) return;
              row.setDesc(`${label} selected. Run sync to apply.`);
              status.setText(`${--remaining} choices remaining.`);
              if (remaining === 0) {
                this.close();
                new Notice('Conflict choices saved. Run sync to apply them.');
              }
            } catch (error) {
              if (generation !== this.generation) return;
              chosen = false;
              buttons.forEach((control, index): void => { control.setDisabled(index === 0 && change.canKeepLocal === false); });
              row.setDesc(description);
              status.setText(error instanceof Error ? error.message : 'Could not save this conflict choice. Please try again.');
              new Notice('Could not save this conflict choice. Please try again.');
            }
          });
        });
      }
    }
    new Setting(this.contentEl).addButton(button => button.setButtonText('Close').onClick(() => this.close()));
  }
  onClose(): void { this.generation++; this.contentEl.empty(); }
}
