import {
  App, MarkdownView, Modal, Notice, Platform, Plugin,
  TFile, editorLivePreviewField, htmlToMarkdown, requestUrl, sanitizeHTMLToDom
} from 'obsidian';
import type { Menu } from 'obsidian';
import { HardcoverClient, ReviewCancelled } from './api.ts';
import type { Http } from './api.ts';
import {
  DEFAULT_FIELDS, isInFolder, planSync,
  renderLists, validateFields, vaultPath
} from './core.ts';
import type { Fields, Note } from './core.ts';
import { bookNoteBody, frontmatter, prepareBookTemplate, renderBookNote, scanBookNote } from './book-template.ts';
import type { TemplateEngine } from './book-template.ts';
import { DEFAULT_METADATA_LAYOUT, defaultBookTemplate, planBookLayout, resolveLayout, writesYaml } from './book-layout.ts';
import type { LayoutSettings, ManagedKeys } from './book-layout.ts';
import { TemplateBookContext } from './template-book.ts';
import type { TemplateBook, TemplateFiles } from './template-book.ts';
import { hideSyncMarkers } from './preview-markers.ts';
import { canPublishReviews, HardcoverOAuth, OAUTH_ACTION, resolveOAuthClientId } from './oauth.ts';
import { HardcoverSettings } from './settings.ts';
import { confirmReview, planReviewImport, reviewDraft, reviewIdentity } from './review.ts';
import { ReviewPreviewModal } from './review-modal.ts';
import { SyncPreviewModal } from './sync-preview.ts';
import { formatPerformanceReports, SyncPerformance } from './performance.ts';
import type { SyncPerformanceReport } from './performance.ts';
import type { CatalogCacheData } from './catalog-cache.ts';
import { DEFAULT_REVIEW_HEADING, reviewHeadingText } from './review-heading.ts';
import { DEFAULT_WRITEBACK, isSessionField, planReadingSync, READING_FIELDS, READING_LABELS, READING_MAPPING, readingLabel, sessionIdentity, setReadingValue } from './reading-sync.ts';
import type { ReadingBaselines, ReadingField, ReadingPlan, ReadingWriteback } from './reading-sync.ts';
import { ReadingConflictsModal } from './reading-modal.ts';
import type { ReadingConflict } from './reading-modal.ts';

interface Settings {
  tokenSecret: string; folder: string; polling: boolean; intervalMinutes: number;
  authMethod: 'oauth' | 'token'; oauthClientId: string; oauthSecretId: string;
  fields: Fields;
  templatePath: string; templateEngine: TemplateEngine;
  reviewPublishing: boolean; reviewImport: boolean; reviewHeading: string;
  metadataLayout: LayoutSettings; excludedFolders: string[];
  readingWriteback: ReadingWriteback;
}
interface State {
  settings: Settings;
  userId: number | null;
  managedKeys: Record<string, ManagedKeys>;
  reviewBaselines: Record<string, string>;
  readingBaselines: ReadingBaselines;
  catalogCache?: CatalogCacheData;
}
const DEFAULTS: Settings = {
  tokenSecret: 'hardcover-sync-token', folder: 'Books', polling: false, intervalMinutes: 30,
  authMethod: 'oauth', oauthClientId: '', oauthSecretId: '', reviewPublishing: false, reviewImport: false,
  reviewHeading: DEFAULT_REVIEW_HEADING,
  readingWriteback: { ...DEFAULT_WRITEBACK },
  fields: DEFAULT_FIELDS,
  templatePath: '', templateEngine: 'markdown', metadataLayout: DEFAULT_METADATA_LAYOUT, excludedFolders: []
};
const http: Http = async request => {
  const response = await requestUrl({ ...request, throw: false });
  let json: unknown;
  try { json = response.json; } catch { json = null; }
  return { status: response.status, json, headers: response.headers };
};
const PUBLISH_REVIEW_LABEL = 'Publish review to Hardcover';

function reviewUrlKeys(settings: Settings): string[] {
  const urlKey = resolveLayout(settings.metadataLayout, settings.fields)
    .find(entry => entry.field === 'hardcover_url' && writesYaml(entry.placement))?.name;
  return urlKey ? [settings.fields.url, urlKey] : [settings.fields.url];
}

function isExcludedReviewNote(path: string, settings: Settings): boolean {
  return (settings.templatePath !== '' && path === vaultPath(settings.templatePath)) ||
    settings.excludedFolders.some(folder => isInFolder(path, folder));
}
class ReportModal extends Modal {
  constructor(app: App, private readonly title: string, private readonly lines: string[]) { super(app); }
  onOpen(): void {
    this.contentEl.createEl('h2', { text: this.title });
    const list = this.contentEl.createEl('ul', { cls: 'hardcover-sync-preview' });
    for (const text of this.lines) list.createEl('li', { text });
  }
  onClose(): void { this.contentEl.empty(); }
}

class PerformanceReportModal extends Modal {
  constructor(app: App, private readonly reports: SyncPerformanceReport[]) { super(app); }
  onOpen(): void {
    this.setTitle('Sync performance');
    this.contentEl.createEl('p', { text: 'Measurements stay in memory on this device until the plugin reloads (latest 10 runs). They contain counts and timings only.' });
    this.contentEl.createEl('p', { text: 'Stage elapsed times include request time and pacing waits; do not add those columns together. OAuth work is included in elapsed time; only GraphQL attempts are counted. Preview does not apply changes.' });
    const report = formatPerformanceReports(this.reports);
    const field = this.contentEl.createEl('textarea', { cls: 'hardcover-sync-performance',
      attr: { readonly: '', rows: '18', 'aria-label': 'Sync performance report' } });
    field.value = report;
    this.contentEl.createEl('button', { text: 'Copy report', attr: { type: 'button' } }).addEventListener('click', () => {
      void navigator.clipboard.writeText(report).then(() => new Notice('Performance report copied.'), () => {
        field.focus(); field.select(); new Notice('Copy the selected performance report.');
      });
    });
  }
  onClose(): void { this.contentEl.empty(); }
}

class HardcoverSignInModal extends Modal {
  constructor(app: App, private readonly url: string, private readonly reviewPublishing: boolean,
    private readonly readingWriteback = false) { super(app); }

  onOpen(): void {
    this.setTitle('Connect to Hardcover');
    this.contentEl.createEl('p', {
      text: this.reviewPublishing
        ? 'Open Hardcover in your browser, approve library and review access, and return to this vault.'
        : this.readingWriteback ? 'Open Hardcover in your browser, approve library write access, and return to this vault.'
          : 'Open Hardcover in your browser, approve read access, and allow the browser to return to this vault.'
    });
    const actions = this.contentEl.createDiv({ cls: 'hardcover-sync-sign-in-actions' });
    actions.createEl('a', {
      href: this.url, text: 'Open Hardcover in browser', cls: 'external-link',
      attr: { target: '_blank', rel: 'noopener noreferrer' }
    });
    const copy = actions.createEl('button', { text: 'Copy sign-in link', attr: { type: 'button' } });
    const manual = this.contentEl.createEl('input', {
      cls: 'hardcover-sync-sign-in-link',
      attr: { type: 'text', readonly: '', 'aria-label': 'Hardcover sign-in link' }
    });
    manual.hidden = true;
    manual.value = this.url;
    copy.addEventListener('click', () => {
      void this.copyLink(manual);
    });
  }

  private async copyLink(manual: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.url);
      new Notice('Sign-in link copied. Paste it into your browser.');
    } catch {
      manual.hidden = false;
      manual.focus();
      manual.select();
      new Notice('Copy the selected sign-in link and paste it into your browser.');
    }
  }

  onClose(): void { this.contentEl.empty(); }
}
function invalidYamlReports(notes: Note[]): string[] {
  return notes.filter(note => note.invalidFrontmatter !== undefined).map(note => 'Skipped invalid YAML: ' + note.path);
}

// @lat: [[sync#Plugin lifecycle]]
export default class HardcoverSync extends Plugin {
  private readonly templateBooks = new TemplateBookContext();
  private readonly oauth = new HardcoverOAuth(
    http,
    () => this.config.oauthSecretId ? this.app.secretStorage.getSecret(this.config.oauthSecretId) : null,
    value => {
      if (this.config.oauthSecretId) this.app.secretStorage.setSecret(this.config.oauthSecretId, value);
    }
  );
  private settingsTab?: HardcoverSettings;
  private signInModal?: HardcoverSignInModal;
  private reviewModal?: ReviewPreviewModal;
  private syncModal?: Modal;
  state: State = { settings: { ...DEFAULTS, readingWriteback: { ...DEFAULTS.readingWriteback }, fields: { ...DEFAULT_FIELDS }, metadataLayout: structuredClone(DEFAULT_METADATA_LAYOUT) },
    userId: null, managedKeys: {}, reviewBaselines: {}, readingBaselines: {} };
  private busy = false;
  private stopping = false;
  private timer: number | undefined;
  private status!: HTMLElement;
  private saving: Promise<void> = Promise.resolve();
  private readonly performanceReports: SyncPerformanceReport[] = [];
  get config(): Settings { return this.state.settings; }
  getTemplateBook(config: TemplateFiles): TemplateBook {
    return this.templateBooks.get(config);
  }
  async onload(): Promise<void> {
    this.registerEditorExtension(hideSyncMarkers(editorLivePreviewField));
    const raw = await this.loadData() as Partial<State> | null;
    if (raw) {
      const saved = Object.fromEntries(Object.entries(raw.settings ?? {}).filter(([key]) =>
        Object.hasOwn(DEFAULTS, key))) as Partial<Settings>;
      // Load only active settings and state; retired integrations are dropped on the next save.
      this.state = { userId: raw.userId ?? null, managedKeys: raw.managedKeys ?? {}, reviewBaselines: raw.reviewBaselines ?? {}, readingBaselines: raw.readingBaselines ?? {}, catalogCache: raw.catalogCache, settings: {
        ...DEFAULTS, ...saved, authMethod: saved?.authMethod ?? (saved?.tokenSecret ? 'token' : 'oauth'),
        fields: { ...DEFAULT_FIELDS, ...saved?.fields },
        readingWriteback: Object.fromEntries(READING_FIELDS.map(field => [field, saved.readingWriteback?.[field] === true])),
        metadataLayout: structuredClone(saved.metadataLayout ?? DEFAULT_METADATA_LAYOUT)
      } };
    }
    this.status = this.addStatusBarItem(); this.status.setText('Hardcover: idle');
    this.settingsTab = new HardcoverSettings(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.registerObsidianProtocolHandler(OAUTH_ACTION, params => { void this.finishHardcoverSignIn(params); });
    this.addCommand({ id: 'sync', name: 'Sync reading records now', callback: () => { void this.sync(false); } });
    this.addCommand({ id: 'preview', name: 'Preview reading note changes', callback: () => { void this.sync(true); } });
    this.addCommand({ id: 'refresh-catalog', name: 'Refresh catalog and sync', callback: () => { void this.sync(false, false, false, true); } });
    this.addCommand({ id: 'measure-sync-performance', name: 'Measure sync performance (preview only)', callback: () => { void this.sync(true, false, true); } });
    this.addCommand({ id: 'show-sync-performance', name: 'Show sync performance', callback: () => {
      new PerformanceReportModal(this.app, this.performanceReports).open();
    } });
    this.addCommand({ id: 'publish-review', name: PUBLISH_REVIEW_LABEL, checkCallback: checking => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view?.file) return false;
      if (!checking) void this.previewReview(view);
      return true;
    } });
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, _editor, info) => {
      const view = info instanceof MarkdownView ? info : this.app.workspace.getActiveViewOfType(MarkdownView);
      if (view?.file && view.file === info.file) this.addReviewMenuItem(menu, view);
    }));
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file, _source, leaf) => {
      const view = leaf?.view instanceof MarkdownView ? leaf.view : this.app.workspace.getActiveViewOfType(MarkdownView);
      if (view?.file === file) this.addReviewMenuItem(menu, view);
    }));
    this.addRibbonIcon('refresh-cw', 'Sync Hardcover reading records', () => { void this.sync(false); });
    this.app.workspace.onLayoutReady(() => this.schedule());
  }
  onunload(): void {
    this.stopping = true;
    this.oauth.cancel();
    this.signInModal?.close();
    this.reviewModal?.close();
    this.syncModal?.close();
    if (this.timer !== undefined) window.clearInterval(this.timer);
  }
  async save(): Promise<void> {
    // Serialize settings saves with sync state writes; recover after a failed save.
    this.saving = this.saving.catch(() => undefined).then(() => this.saveData(this.state));
    return this.saving;
  }
  setReadingWriteback(field: ReadingField, enabled: boolean): void {
    if (this.config.readingWriteback[field] === enabled) return;
    this.config.readingWriteback[field] = enabled;
    for (const [key, baseline] of Object.entries(this.state.readingBaselines)) {
      delete baseline[field];
      if (!Object.keys(baseline).length) delete this.state.readingBaselines[key];
    }
  }
  // @lat: [[lat.md/sync#Reading integration#Sync-back control]]
  setSyncBack(enabled: boolean): void {
    for (const field of READING_FIELDS) this.setReadingWriteback(field, enabled);
  }
  schedule(): void {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (!this.config.polling || this.stopping) return;
    const minutes = Math.max(5, Number.isFinite(this.config.intervalMinutes) ? this.config.intervalMinutes : 30);
    this.timer = window.setInterval(() => { void this.sync(false, true); }, minutes * 60000);
    this.registerInterval(this.timer);
  }
  private assertRunning(): void { if (this.stopping) throw new Error('Plugin unloaded; sync stopped.'); }
  private async notes(templatePath: string, excludedFolders: string[], performance: SyncPerformance): Promise<Note[]> {
    const result: Note[] = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      this.assertRunning();
      if (file.path === templatePath || excludedFolders.some(folder => isInFolder(file.path, folder))) {
        performance.counts.notesSkipped++; continue;
      }
      const text = await this.app.vault.read(file);
      result.push(scanBookNote(file.path, text));
      performance.counts.notesScanned++;
    }
    return result;
  }
  private secret(name: string): string {
    const value = this.app.secretStorage.getSecret(name);
    if (!value) throw new Error(`Create or select the secret “${name}” in settings on this device.`);
    return value;
  }
  get hardcoverConnected(): boolean { return this.oauth.session() !== undefined; }
  get hardcoverReviewAuthorized(): boolean { return canPublishReviews(this.oauth.session()); }
  get hardcoverReadingAuthorized(): boolean { return this.oauth.session()?.scopes?.includes('write:library') === true; }
  async startHardcoverSignIn(): Promise<void> {
    if (this.busy) { new Notice('Wait for the current Hardcover Sync operation to finish.'); return; }
    this.busy = true;
    try {
      if (this.hardcoverConnected) throw new Error('Disconnect the existing Hardcover session before connecting again.');
      if (!this.config.oauthSecretId) {
        this.config.oauthSecretId = 'hardcover-sync-oauth-' + crypto.randomUUID();
      }
      await this.save();
      const reviewPublishing = this.config.reviewPublishing === true;
      const readingWriteback = READING_FIELDS.some(field => this.config.readingWriteback[field] === true);
      const url = await this.oauth.begin(resolveOAuthClientId(this.config.oauthClientId), reviewPublishing, readingWriteback);
      this.assertRunning();
      if (Platform.isMobileApp) {
        this.signInModal?.close();
        this.signInModal = new HardcoverSignInModal(this.app, url, reviewPublishing, readingWriteback);
        this.signInModal.open();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
        new Notice('Complete sign-in in your browser, then return to this vault.');
      }
    } catch (error) {
      this.oauth.cancel();
      this.fail(error);
    } finally { this.busy = false; }
  }
  private async finishHardcoverSignIn(params: Record<string, string>): Promise<void> {
    if (this.stopping || this.busy) return;
    this.busy = true;
    try {
      const session = await this.oauth.complete(params);
      if (!session) return;
      this.signInModal?.close();
      try {
        const userId = await new HardcoverClient(http, session.accessToken).viewer();
        this.assertRunning();
        if (this.config.authMethod !== 'oauth' || resolveOAuthClientId(this.config.oauthClientId) !== session.clientId) {
          throw new Error('Hardcover connection settings changed. Start sign-in again.');
        }
        if (this.state.userId !== null && this.state.userId !== userId) {
          throw new Error('This vault is already linked to another Hardcover account.');
        }
        if ((session.scopes?.includes('write:reviews') && this.config.reviewPublishing !== true) ||
          (session.scopes?.includes('write:library') && this.config.reviewPublishing !== true &&
            !READING_FIELDS.some(field => this.config.readingWriteback[field] === true))) {
          throw new Error('Write-back settings changed during sign-in. Connect again to approve the current permissions.');
        }
        this.oauth.remember(session);
      } catch (error) {
        await this.oauth.revoke(session).catch(() => undefined);
        throw error;
      }
      this.status.setText('Hardcover: connected');
      new Notice('Hardcover connected. Run Preview reading note changes to check the import.');
      this.settingsTab?.refreshIfOpen();
    } catch (error) {
      this.signInModal?.close();
      this.fail(error);
    }
    finally { this.busy = false; }
  }
  async disconnectHardcover(): Promise<void> {
    if (this.busy) { new Notice('Wait for the current Hardcover Sync operation to finish.'); return; }
    this.busy = true;
    try {
      await this.oauth.disconnect();
      this.status.setText('Hardcover: disconnected');
      new Notice('Disconnected from Hardcover.');
    } catch (error) { this.fail(error); }
    finally { this.busy = false; }
  }
  private addReviewMenuItem(menu: Menu, view: MarkdownView): void {
    const file = view.file;
    if (!file) return;
    const settings = this.config;
    const path = file.path;
    try {
      if (isExcludedReviewNote(path, settings)) return;
      reviewIdentity(scanBookNote(path, view.getViewData()), settings.fields.id, reviewUrlKeys(settings));
    } catch { return; }
    menu.addItem(item => item.setTitle(PUBLISH_REVIEW_LABEL).setIcon('send').onClick(() => {
      if (view.file === file && file.path === path) void this.previewReview(view);
    }));
  }

  // @lat: [[sync#Review publishing]]
  private async previewReview(view: MarkdownView): Promise<void> {
    if (this.busy) { new Notice('A Hardcover Sync operation is already running.'); return; }
    this.busy = true;
    try {
      const settings = structuredClone(this.config);
      if (settings.reviewPublishing !== true) throw new Error('Enable Publish reviews in Hardcover Sync settings first.');
      if (settings.authMethod === 'oauth' && !this.hardcoverReviewAuthorized) {
        throw new Error('Reconnect to Hardcover with Publish reviews enabled to approve write access.');
      }
      const userId = this.state.userId;
      if (userId === null) throw new Error('Sync reading records once to link this vault to a Hardcover account.');
      const file = view.file;
      if (!file) return;
      const path = file.path;
      if (isExcludedReviewNote(path, settings)) throw new Error('This note is excluded from Hardcover Sync.');
      validateFields(settings.fields);
      const urlKeys = reviewUrlKeys(settings);
      const readDraft = () => reviewDraft(scanBookNote(path, view.getViewData()), settings.fields.id, urlKeys, settings.reviewHeading);
      const draft = readDraft();
      const secret = settings.authMethod === 'token' ? this.secret(settings.tokenSecret) : undefined;
      const clientId = resolveOAuthClientId(settings.oauthClientId);
      const assertCurrent = (): void => {
        if (this.stopping || this.config.reviewPublishing !== true || this.config.authMethod !== settings.authMethod ||
          this.config.reviewHeading !== settings.reviewHeading ||
          this.state.userId !== userId || view.file !== file || file.path !== path ||
          this.app.vault.getAbstractFileByPath(path) !== file ||
          (secret !== undefined && (this.config.tokenSecret !== settings.tokenSecret || this.secret(settings.tokenSecret) !== secret)) ||
          (secret === undefined && (this.config.oauthSecretId !== settings.oauthSecretId ||
            resolveOAuthClientId(this.config.oauthClientId) !== clientId || !this.hardcoverReviewAuthorized))) {
          throw new ReviewCancelled('The book note, review settings, or Hardcover connection changed. Open a new preview.');
        }
        let current;
        try { current = readDraft(); } catch { throw new ReviewCancelled('The review or book reference changed. Open a new preview.'); }
        if (JSON.stringify(current) !== JSON.stringify(draft)) throw new ReviewCancelled('The review or book reference changed. Open a new preview.');
      };
      const client = new HardcoverClient(http, secret ?? (rejected => this.oauth.accessToken(clientId, rejected)));
      if (await client.viewer() !== userId) throw new Error('This vault is linked to another Hardcover account.');
      const target = await client.reviewTarget(userId, draft);
      assertCurrent();
      this.reviewModal?.close();
      const modal: ReviewPreviewModal = new ReviewPreviewModal(this.app, userId, target, draft.markdown, async (previewed, spoilers) => {
        if (this.busy) { new Notice('Wait for the current Hardcover Sync operation to finish.'); return; }
        this.busy = true;
        try {
          const ensurePreview = (): void => {
            if (!modal.isPreviewActive) throw new ReviewCancelled('Review preview closed.');
            assertCurrent();
          };
          return await confirmReview(client, userId, draft, previewed, spoilers, ensurePreview);
        } catch (error) {
          const wasOpen = modal.isPreviewActive;
          if (wasOpen) modal.close();
          if (!this.stopping && (wasOpen || !(error instanceof ReviewCancelled))) this.fail(error);
        } finally { this.busy = false; }
      });
      this.reviewModal = modal;
      modal.open();
    } catch (error) { this.fail(error); }
    finally { this.busy = false; }
  }
  async sync(preview: boolean, silent = false, showPerformance = false, refreshCatalog = false): Promise<void> {
    if (this.busy) { if (!silent) new Notice('A Hardcover Sync operation is already running.'); return; }
    if (silent && this.config.authMethod === 'oauth' && !this.hardcoverConnected) return;
    this.busy = true; this.status.setText('Hardcover: syncing…');
    const performance = new SyncPerformance({ mode: preview ? 'preview' : silent ? 'poll' : 'manual',
      version: this.manifest.version, platform: Platform.isMobile ? 'mobile' : 'desktop',
      boundBeforeRun: this.state.userId !== null, reviewImport: this.config.reviewImport === true,
      template: this.config.templatePath ? this.config.templateEngine : 'builtin', refreshCatalog });
    let outcome: SyncPerformanceReport['outcome'] = 'failed';
    try {
      // Capture configuration for one operation; settings changes affect the next run.
      const settings = structuredClone(this.config);
      const reviewHeading = reviewHeadingText(settings.reviewHeading);
      validateFields(settings.fields); const folder = vaultPath(settings.folder);
      if (settings.excludedFolders.some(excluded => isInFolder(folder, excluded))) {
        throw new Error('Choose a book folder outside the excluded folders.');
      }
      const layout = resolveLayout(settings.metadataLayout, settings.fields);
      const personalToken = settings.authMethod === 'token' ? this.secret(settings.tokenSecret) : undefined;
      const token = (rejected?: string): Promise<string> => this.oauth.accessToken(resolveOAuthClientId(settings.oauthClientId), rejected);
      const client = new HardcoverClient(
        http, personalToken ?? token, undefined, performance
      );
      const library = await client.library(settings.reviewImport === true ? html => htmlToMarkdown(sanitizeHTMLToDom(html)) : undefined,
        { catalogCache: this.state.catalogCache, refreshCatalog });
      this.assertRunning();
      if (this.state.userId !== null && library.userId !== this.state.userId)
        throw new Error('This plugin is bound to another Hardcover account. Use a separate vault for a different account.');
      const templatePath = settings.templatePath ? vaultPath(settings.templatePath) : '';
      performance.stage('scan');
      const notes = await this.notes(templatePath, settings.excludedFolders, performance);
      performance.stage('plan');
      const skipped = invalidYamlReports(notes);
      const before = new Map(notes.map(note => [note.path, note]));
      const namespace = String(library.userId);
      const managed = this.state.managedKeys[namespace] ?? {};
      const urlKey = layout.find(entry => entry.field === 'hardcover_url' && writesYaml(entry.placement))?.name;
      const matched = planSync(library.books, notes, folder, settings.fields, urlKey);
      const readingPlans = new Map<number, ReadingPlan>();
      const readingLines: string[] = [], readingConflicts: ReadingConflict[] = [];
      const prepared = matched.map(action => {
        if (action.kind === 'conflict' || !action.path) return action;
        const key = `${namespace}:${action.book.id}`;
        const plan = planReadingSync(action.book, before.get(action.path), layout, settings.readingWriteback, this.state.readingBaselines[key]);
        readingPlans.set(action.book.id, plan);
        if (plan.blocked) return { ...action, kind: 'conflict' as const, reason: plan.blocked };
        for (const change of plan.changes) {
          if (change.direction === 'equal') continue;
          const context = change.session ? `; session ${change.session.sessionId ?? 'none'}, edition ${change.session.editionId ?? 'none'}, started ${plan.book.readingSession?.started ?? 'empty'}, finished ${plan.book.readingSession?.finished ?? 'empty'}` : '';
          readingLines.push(`${action.path}: ${READING_LABELS[change.field]} — ${change.direction}; Obsidian: ${readingLabel(change.field, change.local)}, Hardcover: ${readingLabel(change.field, change.remote)}${context}${change.reason ? '. ' + change.reason : ''}`);
          if (change.direction === 'conflict') readingConflicts.push({ key, path: action.path, entryId: action.book.entryId!, change });
        }
        return { ...action, book: plan.book };
      });
      if (settings.authMethod === 'oauth' && !this.hardcoverReadingAuthorized &&
        [...readingPlans.values()].some(plan => plan.changes.some(change => change.direction === 'upload'))) {
        readingLines.push('Uploads require library write access. Disconnect and reconnect with the bidirectional fields enabled.');
      }
      const actions = planBookLayout(prepared, before, settings.fields, layout, managed);
      for (const action of actions) {
        if (action.kind === 'create') performance.counts.plannedCreates++;
        else if (action.kind === 'update') performance.counts.plannedUpdates++;
        else if (action.kind === 'unchanged') performance.counts.unchanged++;
        else if (action.kind === 'conflict') performance.counts.conflicts++;
      }
      const dashboardPath = `${folder}/Reading lists.md`;
      const existing = this.app.vault.getAbstractFileByPath(dashboardPath);
      if (existing && (!(existing instanceof TFile) || !(await this.app.vault.read(existing)).startsWith('<!-- hardcover-sync:reading-lists -->')))
        throw new Error('Reading lists.md already exists and is not owned by Hardcover Sync. Choose another folder.');
      const createFromTemplate = actions.some(action => action.kind === 'create')
        ? await prepareBookTemplate(this.app, templatePath, settings.templateEngine, folder, this.templateBooks)
        : undefined;
      if (preview) {
        const reviews: string[] = [];
        for (const action of actions) {
          this.assertRunning();
          const remote = action.book.review;
          if (!remote || action.kind === 'conflict' || !action.path) continue;
          if (action.kind === 'create') {
            if (remote.markdown?.trim()) reviews.push(`Review available for new note: ${action.path}`);
            else if (remote.hasReview) reviews.push(`${action.path}: Hardcover reports a review but returned no readable text.`);
            continue;
          }
          const baseline = this.state.reviewBaselines[`${namespace}:${action.book.id}`];
          const plan = await planReviewImport(before.get(action.path)?.body ?? '', remote, baseline, reviewHeading);
          if (plan.kind === 'import') reviews.push(`Import review: ${action.path}`);
          if (plan.kind === 'conflict') reviews.push(`${action.path}: ${plan.reason}`);
        }
        outcome = 'success';
        if (!showPerformance) {
          this.syncModal?.close();
          this.syncModal = new SyncPreviewModal(this.app, actions, skipped, reviews, folder,
            [...new Set([settings.fields.id, settings.fields.url, ...(urlKey ? [urlKey] : [])])], readingLines,
            [...readingPlans].flatMap(([bookId, plan]) => plan.changes.map(change => ({ bookId, direction: change.direction }))));
          this.syncModal.open();
        }
        this.status.setText('Hardcover: preview ready'); return;
      }
      let created = 0, updated = 0;
      let reviewsImported = 0;
      performance.stage('apply');
      const reviewIssues: string[] = [];
      const readingIssues: string[] = [];
      let uploaded = 0;
      let stateChanged = false;
      try {
        for (const action of actions) {
          this.assertRunning();
          if (action.kind === 'conflict' || !action.path) continue;
          const assertReadingSettings = (): void => {
            this.assertRunning();
            if (JSON.stringify(this.config.readingWriteback) !== JSON.stringify(settings.readingWriteback) ||
              JSON.stringify(this.config.metadataLayout) !== JSON.stringify(settings.metadataLayout) ||
              JSON.stringify(this.config.fields) !== JSON.stringify(settings.fields) ||
              JSON.stringify(this.config.excludedFolders) !== JSON.stringify(settings.excludedFolders) ||
              this.config.templatePath !== settings.templatePath || this.config.authMethod !== settings.authMethod ||
              (personalToken !== undefined && this.secret(settings.tokenSecret) !== personalToken) ||
              (this.state.userId !== null && this.state.userId !== library.userId) ||
              this.config.tokenSecret !== settings.tokenSecret || this.config.oauthSecretId !== settings.oauthSecretId ||
              this.config.oauthClientId !== settings.oauthClientId) throw new ReviewCancelled('Sync settings changed. Run sync again.');
          };
          assertReadingSettings();
          const readingPlan = readingPlans.get(action.book.id);
          const uploads = readingPlan?.changes.filter(change => change.direction === 'upload') ?? [];
          const readingKey = `${namespace}:${action.book.id}`;
          if (uploads.length) {
            try {
              if (settings.authMethod === 'oauth' && !this.hardcoverReadingAuthorized) throw new Error('Reconnect to approve library write access.');
              if (await client.viewer() !== library.userId) throw new Error('The Hardcover account changed.');
              const assertLocal = async (): Promise<void> => {
                assertReadingSettings();
                if (settings.authMethod === 'oauth' && !this.hardcoverReadingAuthorized) throw new ReviewCancelled('Library write access changed. Reconnect.');
                const file = this.app.vault.getFileByPath(action.path);
                if (!file || file.path !== action.path) throw new ReviewCancelled('The book note moved during sync.');
                const note = scanBookNote(action.path, await this.app.vault.read(file));
                assertReadingSettings();
                if (this.app.vault.getFileByPath(action.path) !== file) throw new ReviewCancelled('The book note was replaced during sync.');
                if (JSON.stringify(note.frontmatter) !== JSON.stringify(before.get(action.path)?.frontmatter))
                  throw new ReviewCancelled('The book properties changed during sync.');
              };
              for (const sessionGroup of [false, true]) {
                const group = uploads.filter(change => isSessionField(change.field) === sessionGroup);
                if (!group.length) continue;
                const target = await client.readingTarget(library.userId, action.book.id, sessionGroup);
                if (target.entryId !== action.book.entryId || target.sessionIssue || group.some(change => {
                  const value = isSessionField(change.field) ? target.readingSession?.[change.field] ?? null : target[change.field];
                  return value !== change.remote || (sessionGroup && (change.session?.sessionId !== target.readingSession?.id ||
                    change.session?.editionId !== target.readingSession?.editionId));
                })) throw new Error('Hardcover values, reading session, or edition changed after planning. Sync again to review the conflict.');
                await assertLocal();
                const baselines = this.state.readingBaselines[readingKey] ??= {};
                for (const change of group) baselines[change.field] = {
                  path: action.path, property: change.property, entryId: target.entryId, ...change.session,
                  value: change.remote, pending: { from: change.remote, to: change.value }
                };
                // Persist each group's identity and intent before its send-once mutation.
                this.state.userId = library.userId;
                await this.save();
                const patch = Object.fromEntries(group.map(change => [change.field, change.value]));
                if (sessionGroup) await client.updateSession(target, target.readingSession!, patch, assertLocal);
                else await client.updateReading(target, patch, assertLocal);
                for (const change of group) {
                  baselines[change.field] = { path: action.path, property: change.property, entryId: target.entryId, ...change.session, value: change.value };
                  const remoteBook = library.books.find(book => book.id === action.book.id)!;
                  setReadingValue(remoteBook, change.field, change.value);
                }
                uploaded += group.length;
                stateChanged = true;
                await this.save();
              }
            } catch (error) {
              readingIssues.push(`${action.path}: ${(error as Error).message}`);
              continue; // Preserve the note and baselines until the upload is confirmed.
            }
          }
          const { output } = action;
          const id = String(action.book.id);
          const reviewKey = `${namespace}:${id}`;
          if (action.kind === 'create') {
            await this.ensureFolder(folder); this.assertRunning();
            if (createFromTemplate) {
              await createFromTemplate(action.path, action.book, output, action.remove);
            } else {
              await this.app.vault.create(action.path, renderBookNote(defaultBookTemplate(action.book, reviewHeading), output));
            }
            // A newly created note cannot have been edited since the old review import.
            if (Object.hasOwn(this.state.reviewBaselines, reviewKey)) {
              delete this.state.reviewBaselines[reviewKey];
              stateChanged = true;
            }
            created++;
            performance.counts.created++;
          } else if (action.kind === 'update') {
            const file = this.app.vault.getAbstractFileByPath(action.path);
            if (!(file instanceof TFile)) throw new Error('A book note moved during sync. Run sync again.');
            await this.app.vault.process(file, text => {
              assertReadingSettings();
              if (JSON.stringify(frontmatter(text)) !== JSON.stringify(before.get(action.path)?.frontmatter))
                throw new Error('A book’s properties changed during sync. Run sync again.');
              return renderBookNote(text, output, action.remove);
            });
            updated++;
            performance.counts.updated++;
          }
          // Downloads establish a baseline only after the note was successfully written.
          if (readingPlan && READING_FIELDS.some(field => settings.readingWriteback[field] === true)) {
            const baselines = this.state.readingBaselines[readingKey] ??= {};
            for (const field of READING_FIELDS) {
              if (settings.readingWriteback[field] !== true) { delete baselines[field]; continue; }
              const change = readingPlan.changes.find(change => change.field === field);
              if (change?.direction === 'conflict') continue;
              const property = layout.find(entry => entry.field === READING_MAPPING[field])!.name;
              const next = { path: action.path, property, entryId: action.book.entryId!, value: action.book[field],
                ...(isSessionField(field) ? sessionIdentity(action.book.readingSession) : {}) };
              if (JSON.stringify(baselines[field]) !== JSON.stringify(next)) {
                baselines[field] = next;
                stateChanged = true;
              }
            }
          }
          const keys = Object.keys(output.properties);
          if (JSON.stringify(managed[id]) !== JSON.stringify(keys)) {
            managed[id] = keys;
            stateChanged = true;
          }
          const remote = action.book.review;
          if (!remote || (!remote.hasReview && !remote.markdown?.trim()) || this.config.reviewImport !== true ||
            this.config.reviewHeading !== settings.reviewHeading) continue;
          const file = this.app.vault.getFileByPath(action.path);
          if (!file) { reviewIssues.push(`${action.path}: The review note moved during sync.`); continue; }
          const source = await this.app.vault.read(file);
          const note = scanBookNote(action.path, source);
          const [match] = planSync([action.book], [note], folder, settings.fields, urlKey);
          if (match.path !== action.path || (match.kind !== 'update' && match.kind !== 'unchanged')) {
            reviewIssues.push(`${action.path}: The note’s book link changed during sync.`);
            continue;
          }
          const baseline = this.state.reviewBaselines[reviewKey];
          const plan = await planReviewImport(note.body ?? '', remote, baseline, reviewHeading);
          if (plan.kind === 'skip') continue;
          if (plan.kind === 'conflict') { reviewIssues.push(`${action.path}: ${plan.reason}`); continue; }
          this.assertRunning();
          if (this.config.reviewImport !== true || this.config.reviewHeading !== settings.reviewHeading) continue;
          if (plan.kind === 'import') {
            let applied = false;
            await this.app.vault.process(file, current => {
              this.assertRunning();
              if (this.config.reviewImport !== true || this.config.reviewHeading !== settings.reviewHeading || current !== source || file.path !== action.path) return current;
              applied = true;
              return current.slice(0, current.length - bookNoteBody(current).length) + plan.body;
            });
            if (!applied) { reviewIssues.push(`${action.path}: The note changed during review import.`); continue; }
            reviewsImported++;
            performance.counts.reviewsImported++;
          }
          if (baseline !== plan.fingerprint) {
            this.state.reviewBaselines[reviewKey] = plan.fingerprint;
            stateChanged = true;
          }
        }
      } finally {
        if (stateChanged) {
          this.state.managedKeys[namespace] = managed;
          await this.save();
        }
      }
      this.assertRunning(); await this.ensureFolder(folder);
      const dashboard = renderLists(library.books);
      if (existing instanceof TFile) {
        if (await this.app.vault.read(existing) !== dashboard) {
          await this.app.vault.process(existing, current => {
            if (!current.startsWith('<!-- hardcover-sync:reading-lists -->')) throw new Error('Reading lists ownership marker changed.');
            return dashboard;
          });
          performance.counts.dashboardWrites++;
        }
      } else {
        await this.app.vault.create(dashboardPath, dashboard);
        performance.counts.dashboardWrites++;
      }
      this.state.userId = library.userId;
      const previousCache = this.state.catalogCache;
      this.state.catalogCache = library.catalogCache;
      try { await this.save(); }
      catch (error) { this.state.catalogCache = previousCache; throw error; }
      outcome = readingIssues.length ? 'failed' : 'success';
      const conflicts = actions.filter(a => a.kind === 'conflict');
      const issues = [
        ...conflicts.map(a => `${a.path}: ${a.reason}`), ...skipped, ...reviewIssues, ...readingIssues
      ];
      if (readingConflicts.length && !silent) {
        this.syncModal?.close();
        this.syncModal = new ReadingConflictsModal(this.app, readingConflicts, async (conflict, choice) => {
          if (this.busy) throw new Error('Wait for sync to finish.');
          const baselines = this.state.readingBaselines[conflict.key] ??= {};
          const previous = baselines[conflict.change.field];
          baselines[conflict.change.field] = { path: conflict.path, property: conflict.change.property, entryId: conflict.entryId,
            value: conflict.change.remote, ...conflict.change.session, resolution: { local: conflict.change.local, remote: conflict.change.remote, choice } };
          try { await this.save(); }
          catch (error) {
            if (previous) baselines[conflict.change.field] = previous;
            else delete baselines[conflict.change.field];
            throw error;
          }
        }, issues);
        this.syncModal.open();
      } else if (conflicts.length || (!silent && issues.length)) {
        this.syncModal?.close();
        this.syncModal = new ReportModal(this.app, 'Sync issues', issues);
        this.syncModal.open();
      } else if (!silent) this.syncModal?.close();
      const skippedCount = skipped.length ? `, ${skipped.length} with invalid YAML` : '';
      const reviewCount = settings.reviewImport === true ? `, ${reviewsImported} reviews imported${reviewIssues.length ? `, ${reviewIssues.length} review issues` : ''}` : '';
      const readingCount = uploaded || readingConflicts.length || readingIssues.length
        ? `, ${uploaded} fields uploaded, ${readingConflicts.length} field conflicts, ${readingIssues.length} upload issues` : '';
      this.status.setText(`Hardcover: ${created} new, ${updated} updated${conflicts.length ? `, ${conflicts.length} conflicts` : ''}${skippedCount}${reviewCount}${readingCount}`);
      if (!silent) new Notice(`Hardcover: ${created} created, ${updated} updated, ${conflicts.length} conflicts${skippedCount}${reviewCount}${readingCount}.`);
    } catch (error) { this.fail(error); }
    finally {
      this.busy = false;
      this.performanceReports.push(performance.finish(outcome));
      if (this.performanceReports.length > 10) this.performanceReports.shift();
      if (showPerformance) new PerformanceReportModal(this.app, this.performanceReports).open();
    }
  }
  private async ensureFolder(folder: string): Promise<void> {
    const parts = folder.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join('/'); if (!this.app.vault.getAbstractFileByPath(path)) await this.app.vault.createFolder(path);
    }
  }
  private fail(error: unknown): void {
    this.status.setText('Hardcover: needs attention');
    new Notice(error instanceof Error ? error.message : 'Hardcover Sync failed.');
  }
}
