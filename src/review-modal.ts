import { App, Modal, Notice, Setting } from 'obsidian';
import type { ReviewTarget } from './api.ts';
import type { confirmReview } from './review.ts';

const VISIBILITY: Record<number, string> = { 1: 'Public', 2: 'Followers', 3: 'Private' };

export class ReviewPreviewModal extends Modal {
  private previewActive = false;
  private spoilers: boolean;

  constructor(app: App, private readonly account: number, private target: ReviewTarget,
    private readonly markdown: string,
    private readonly publish: (target: ReviewTarget, spoilers: boolean) => Promise<Awaited<ReturnType<typeof confirmReview>> | undefined>) {
    super(app);
    this.spoilers = target.spoilers;
  }

  get isPreviewActive(): boolean { return this.previewActive; }

  onOpen(): void {
    this.previewActive = true;
    this.setTitle('Preview review for Hardcover');
    this.render();
  }

  onClose(): void {
    this.previewActive = false;
    this.contentEl.empty();
  }

  private showLatest(target: ReviewTarget): void {
    if (!this.previewActive) return;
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
    const status = el.createEl('p', { attr: { role: 'status' } });
    status.hidden = true;
    new Setting(el)
      .addButton(button => button.setButtonText('Cancel').onClick(() => this.close()))
      .addButton(button => button.setButtonText(this.target.markdown || this.target.legacyReview ? 'Replace review' : 'Publish review')
        .setCta().onClick(async () => {
          button.setDisabled(true);
          status.setText('Checking and publishing your review…');
          status.hidden = false;
          try {
            const result = await this.publish(this.target, this.spoilers);
            if (typeof result === 'object') this.showLatest(result);
            else if (result) {
              if (this.previewActive) this.close();
              new Notice(result === 'published' ? 'Review published to Hardcover.' : 'This review is already up to date on Hardcover.');
            }
          } finally {
            status.hidden = true;
            button.setDisabled(false);
          }
        }));
  }
}
