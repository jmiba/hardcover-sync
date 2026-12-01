import { App, Modal, Setting } from 'obsidian';
import type { ReviewTarget } from './api.ts';

const VISIBILITY: Record<number, string> = { 1: 'Public', 2: 'Followers', 3: 'Private' };

export class ReviewPreviewModal extends Modal {
  private active = false;
  private spoilers: boolean;

  constructor(app: App, private readonly account: number, private target: ReviewTarget,
    private readonly markdown: string, private readonly publish: (spoilers: boolean) => Promise<void>) {
    super(app);
    this.spoilers = target.spoilers;
  }

  get isOpen(): boolean { return this.active; }

  onOpen(): void {
    this.active = true;
    this.setTitle('Preview review for Hardcover');
    this.render();
  }

  onClose(): void {
    this.active = false;
    this.contentEl.empty();
  }

  showLatest(target: ReviewTarget): void {
    if (!this.active) return;
    this.target = target;
    this.spoilers = target.spoilers;
    this.render('The Hardcover entry changed. Review the latest version before publishing.');
  }

  private render(message?: string): void {
    const el = this.contentEl;
    el.empty();
    el.createEl('p', { text: `${this.target.title} · Hardcover account #${this.account}` });
    el.createEl('p', { text: `Library entry visibility: ${VISIBILITY[this.target.visibility] ?? 'Unknown'}. Review text will be sent to Hardcover.` });
    if (message) el.createEl('p', { text: message, attr: { role: 'status' } });
    const previews = el.createDiv({ cls: 'hardcover-sync-review-preview' });
    previews.createEl('h3', { text: 'Current Hardcover review' });
    previews.createEl('pre', { text: this.target.markdown || this.target.legacyReview || 'No existing review.' });
    previews.createEl('h3', { text: 'Review to publish' });
    previews.createEl('pre', { text: this.markdown });
    new Setting(el).setName('Contains spoilers').addToggle(toggle => toggle.setValue(this.spoilers).onChange(value => { this.spoilers = value; }));
    new Setting(el)
      .addButton(button => button.setButtonText('Cancel').onClick(() => this.close()))
      .addButton(button => button.setButtonText(this.target.markdown || this.target.legacyReview ? 'Replace review' : 'Publish review')
        .setCta().onClick(() => {
          button.setDisabled(true);
          void this.publish(this.spoilers).finally(() => button.setDisabled(false));
        }));
  }
}
