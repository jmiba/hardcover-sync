import {
  App, FuzzySuggestModal, Modal, Notice, Platform, Plugin, PluginSettingTab, SecretComponent, Setting, SuggestModal,
  TFile, editorLivePreviewField, requestUrl, setIcon
} from 'obsidian';
import { HardcoverClient, NextcloudClient } from './api.ts';
import type { Http } from './api.ts';
import {
  DEFAULT_FIELDS, canonicalUrl, isInFolder, mergeHighlights, planSync,
  renderLists, textLabel, updateOutbox, validateFields, vaultPath
} from './core.ts';
import type { Fields, Frontmatter, GoodreadsJob, Note } from './core.ts';
import { DEMO_BOOKS } from './demo.ts';
import { frontmatter, prepareBookTemplate, renderBookNote, scanBookNote } from './book-template.ts';
import type { TemplateEngine } from './book-template.ts';
import { BOOK_FIELDS, BOOK_INFO_PLACEHOLDER, legacyProperty, planBookLayout, resolveLayout, writesYaml } from './book-layout.ts';
import type { BookField, LayoutSettings, ManagedKeys, Placement } from './book-layout.ts';
import { TemplateBookContext } from './template-book.ts';
import type { TemplateBook, TemplateFiles } from './template-book.ts';
import { hideSyncMarkers } from './preview-markers.ts';
import { HardcoverOAuth, OAUTH_ACTION, resolveOAuthClientId } from './oauth.ts';

interface Settings {
  tokenSecret: string; folder: string; polling: boolean; intervalMinutes: number; demo: boolean;
  authMethod: 'oauth' | 'token'; oauthClientId: string; oauthSecretId: string;
  fields: Fields; nextcloudEnabled: boolean; nextcloudHost: string; nextcloudUsername: string;
  nextcloudSecret: string; goodreadsQueue: boolean;
  templatePath: string; templateEngine: TemplateEngine;
  metadataLayout: LayoutSettings; excludedFolders: string[];
}
interface State { settings: Settings; userId: number | null; baseline: Record<string, string>; pending: GoodreadsJob[]; managedKeys: Record<string, ManagedKeys> }
const DEFAULTS: Settings = {
  tokenSecret: 'hardcover-sync-token', folder: 'Books', polling: false, intervalMinutes: 30, demo: false,
  authMethod: 'oauth', oauthClientId: '', oauthSecretId: '',
  fields: DEFAULT_FIELDS, nextcloudEnabled: false, nextcloudHost: '', nextcloudUsername: '',
  nextcloudSecret: 'hardcover-sync-nextcloud', goodreadsQueue: false,
  templatePath: '', templateEngine: 'markdown', metadataLayout: {}, excludedFolders: []
};
const http: Http = async request => {
  const response = await requestUrl({ ...request, throw: false });
  let json: unknown;
  try { json = response.json; } catch { json = null; }
  return { status: response.status, json, headers: response.headers };
};
class ReportModal extends Modal {
  constructor(app: App, private readonly title: string, private readonly lines: string[]) { super(app); }
  onOpen(): void {
    this.contentEl.createEl('h2', { text: this.title });
    const list = this.contentEl.createEl('ul', { cls: 'hardcover-sync-preview' });
    for (const text of this.lines) list.createEl('li', { text });
  }
  onClose(): void { this.contentEl.empty(); }
}

class HardcoverSignInModal extends Modal {
  constructor(app: App, private readonly url: string) { super(app); }

  onOpen(): void {
    this.setTitle('Connect to Hardcover');
    this.contentEl.createEl('p', {
      text: 'Open Hardcover in your browser, approve read access, and allow the browser to return to this vault.'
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
class CloudNotePicker extends SuggestModal<{ id: number; title: string }> {
  constructor(app: App, private readonly notes: { id: number; title: string }[], private readonly choose: (id: number) => void) { super(app); this.setPlaceholder('Choose the KOReader export for this book'); }
  getSuggestions(query: string) { return this.notes.filter(n => n.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())); }
  renderSuggestion(note: { id: number; title: string }, el: HTMLElement): void { el.setText(`${note.title} (${note.id})`); }
  onChooseSuggestion(note: { id: number }): void { this.choose(note.id); }
}

class VaultFolderPicker extends FuzzySuggestModal<string> {
  constructor(app: App, placeholder: string, private readonly folders: string[], private readonly choose: (path: string) => void) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getItems(): string[] { return this.folders; }
  getItemText(path: string): string { return path; }
  onChooseItem(path: string): void { this.choose(path); }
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
  state: State = { settings: { ...DEFAULTS, fields: { ...DEFAULT_FIELDS }, metadataLayout: {} }, userId: null, baseline: {}, pending: [], managedKeys: {} };
  private busy = false;
  private stopping = false;
  private timer: number | undefined;
  private status!: HTMLElement;
  private saving: Promise<void> = Promise.resolve();
  get config(): Settings { return this.state.settings; }
  getTemplateBook(config: TemplateFiles): TemplateBook {
    return this.templateBooks.get(config);
  }
  async onload(): Promise<void> {
    this.registerEditorExtension(hideSyncMarkers(editorLivePreviewField));
    const raw = await this.loadData() as Partial<State> | null;
    if (raw) {
      const saved = raw.settings;
      this.state = { ...this.state, ...raw, settings: {
        ...DEFAULTS, ...saved, authMethod: saved?.authMethod ?? (saved?.tokenSecret ? 'token' : 'oauth'),
        fields: { ...DEFAULT_FIELDS, ...saved?.fields }
      } };
    }
    this.status = this.addStatusBarItem(); this.status.setText('Hardcover: idle');
    this.settingsTab = new HardcoverSettings(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.registerObsidianProtocolHandler(OAUTH_ACTION, params => { void this.finishHardcoverSignIn(params); });
    this.addCommand({ id: 'sync', name: 'Sync reading records now', callback: () => { void this.sync(false); } });
    this.addCommand({ id: 'preview', name: 'Preview reading note changes', callback: () => { void this.sync(true); } });
    this.addCommand({ id: 'highlights', name: 'Import linked Nextcloud highlights', callback: () => { void this.importHighlights(); } });
    this.addCommand({ id: 'link-highlights', name: 'Link current book to a Nextcloud note', callback: () => { void this.linkHighlights(); } });
    this.addCommand({ id: 'goodreads-queue', name: 'Review Goodreads update queue', callback: () => this.reviewGoodreads() });
    this.addRibbonIcon('refresh-cw', 'Sync Hardcover reading records', () => { void this.sync(false); });
    this.app.workspace.onLayoutReady(() => this.schedule());
  }
  onunload(): void {
    this.stopping = true;
    this.oauth.cancel();
    this.signInModal?.close();
    if (this.timer !== undefined) window.clearInterval(this.timer);
  }
  async save(): Promise<void> {
    // Serialize settings saves with sync state writes; recover after a failed save.
    this.saving = this.saving.catch(() => undefined).then(() => this.saveData(this.state));
    return this.saving;
  }
  schedule(): void {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    if (!this.config.polling || this.stopping) return;
    const minutes = Math.max(5, Number.isFinite(this.config.intervalMinutes) ? this.config.intervalMinutes : 30);
    this.timer = window.setInterval(() => { void this.sync(false, true); }, minutes * 60000);
    this.registerInterval(this.timer);
  }
  private assertRunning(): void { if (this.stopping) throw new Error('Plugin unloaded; sync stopped.'); }
  private async notes(templatePath: string, excludedFolders: string[]): Promise<Note[]> {
    const result: Note[] = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      this.assertRunning();
      if (file.path === templatePath || excludedFolders.some(folder => isInFolder(file.path, folder))) continue;
      const text = await this.app.vault.read(file);
      result.push(scanBookNote(file.path, text));
    }
    return result;
  }
  private secret(name: string): string {
    const value = this.app.secretStorage.getSecret(name);
    if (!value) throw new Error(`Create or select the secret “${name}” in settings on this device.`);
    return value;
  }
  get hardcoverConnected(): boolean { return this.oauth.session() !== undefined; }
  async startHardcoverSignIn(): Promise<void> {
    if (this.busy) { new Notice('Wait for the current Hardcover Sync operation to finish.'); return; }
    this.busy = true;
    try {
      if (this.config.demo) throw new Error('Turn off Offline demo to connect to Hardcover.');
      if (this.hardcoverConnected) throw new Error('Disconnect the existing Hardcover session before connecting again.');
      if (!this.config.oauthSecretId) {
        this.config.oauthSecretId = 'hardcover-sync-oauth-' + crypto.randomUUID();
      }
      await this.save();
      const url = await this.oauth.begin(resolveOAuthClientId(this.config.oauthClientId));
      this.assertRunning();
      if (Platform.isMobileApp) {
        this.signInModal?.close();
        this.signInModal = new HardcoverSignInModal(this.app, url);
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
        if (this.config.demo || this.config.authMethod !== 'oauth' || resolveOAuthClientId(this.config.oauthClientId) !== session.clientId) {
          throw new Error('Hardcover connection settings changed. Start sign-in again.');
        }
        if (this.state.userId !== null && this.state.userId !== userId) {
          throw new Error('This vault is already linked to another Hardcover account.');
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
  private cloud(): NextcloudClient {
    if (!this.config.nextcloudEnabled) throw new Error('Enable the Nextcloud highlights branch in settings first.');
    if (!this.config.nextcloudUsername || this.config.nextcloudUsername.includes(':')) throw new Error('Enter a Nextcloud username without a colon.');
    const bytes = new TextEncoder().encode(`${this.config.nextcloudUsername}:${this.secret(this.config.nextcloudSecret)}`);
    return new NextcloudClient(http, this.config.nextcloudHost, `Basic ${btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))}`);
  }
  async sync(preview: boolean, silent = false): Promise<void> {
    if (this.busy) { if (!silent) new Notice('A Hardcover Sync operation is already running.'); return; }
    if (silent && !this.config.demo && this.config.authMethod === 'oauth' && !this.hardcoverConnected) return;
    this.busy = true; this.status.setText('Hardcover: syncing…');
    try {
      // Capture configuration for one operation; settings changes affect the next run.
      const settings = structuredClone(this.config);
      validateFields(settings.fields); const folder = vaultPath(settings.folder);
      if (settings.excludedFolders.some(excluded => isInFolder(folder, excluded))) {
        throw new Error('Choose a book folder outside the excluded folders.');
      }
      const layout = resolveLayout(settings.metadataLayout, settings.fields);
      const token = (rejected?: string): Promise<string> => this.oauth.accessToken(resolveOAuthClientId(settings.oauthClientId), rejected);
      const library = settings.demo ? { userId: null, books: DEMO_BOOKS } : await new HardcoverClient(
        http, settings.authMethod === 'oauth' ? token : this.secret(settings.tokenSecret)
      ).library();
      this.assertRunning();
      if (library.userId !== null && this.state.userId !== null && library.userId !== this.state.userId)
        throw new Error('This plugin is bound to another Hardcover account. Use a separate vault for a different account.');
      const templatePath = settings.templatePath ? vaultPath(settings.templatePath) : '';
      const notes = await this.notes(templatePath, settings.excludedFolders);
      const skipped = invalidYamlReports(notes);
      const before = new Map(notes.map(note => [note.path, note]));
      const namespace = settings.demo ? 'demo' : String(library.userId);
      const managed = this.state.managedKeys[namespace] ?? {};
      const urlKey = layout.find(entry => entry.field === 'hardcover_url' && writesYaml(entry.placement))?.name;
      const matched = planSync(library.books, notes, folder, settings.fields, urlKey);
      const actions = planBookLayout(matched, before, settings.fields, layout, managed);
      const dashboardPath = `${folder}/Reading lists.md`;
      const existing = this.app.vault.getAbstractFileByPath(dashboardPath);
      if (existing && (!(existing instanceof TFile) || !(await this.app.vault.read(existing)).startsWith('<!-- hardcover-sync:reading-lists -->')))
        throw new Error('Reading lists.md already exists and is not owned by Hardcover Sync. Choose another folder.');
      const createFromTemplate = actions.some(action => action.kind === 'create')
        ? await prepareBookTemplate(this.app, templatePath, settings.templateEngine, folder, this.templateBooks)
        : undefined;
      if (preview) {
        new ReportModal(this.app, settings.demo ? 'Demo sync preview' : 'Sync preview', [
          ...actions.filter(a => a.kind !== 'unchanged').map(a => `${a.kind}: ${a.path} — ${a.reason ?? a.book.title}`),
          ...skipped,
          `Refresh reading lists: ${dashboardPath}`, 'Preview only: no notes, highlights, or Goodreads queue were changed.'
        ]).open(); this.status.setText('Hardcover: preview ready'); return;
      }
      let created = 0, updated = 0;
      let keysChanged = false;
      try {
        for (const action of actions) {
          this.assertRunning();
          if (action.kind === 'conflict' || !action.path) continue;
          const { output } = action;
          if (action.kind === 'create') {
            await this.ensureFolder(folder); this.assertRunning();
            if (createFromTemplate) {
              await createFromTemplate(action.path, action.book, output, action.remove);
            } else {
              const info = output.bodyFields.length ? BOOK_INFO_PLACEHOLDER + '\n\n' : '';
              const body = `\n# ${textLabel(action.book.title)}\n\n${info}## My notes\n\n`;
              await this.app.vault.create(action.path, renderBookNote(body, output));
            }
            created++;
          } else if (action.kind === 'update') {
            const file = this.app.vault.getAbstractFileByPath(action.path);
            if (!(file instanceof TFile)) throw new Error('A book note moved during sync. Run sync again.');
            await this.app.vault.process(file, text => {
              if (JSON.stringify(frontmatter(text)) !== JSON.stringify(before.get(action.path)?.frontmatter))
                throw new Error('A book’s properties changed during sync. Run sync again.');
              return renderBookNote(text, output, action.remove);
            });
            updated++;
          }
          const id = String(action.book.id);
          const keys = Object.keys(output.properties);
          if (JSON.stringify(managed[id]) !== JSON.stringify(keys)) {
            managed[id] = keys;
            keysChanged = true;
          }
        }
      } finally {
        if (keysChanged) {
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
        }
      } else await this.app.vault.create(dashboardPath, dashboard);
      if (!settings.demo) {
        const outbox = settings.goodreadsQueue ? updateOutbox(this.state.baseline, this.state.pending, library.books) : { baseline: this.state.baseline, pending: this.state.pending };
        this.state.userId = library.userId; this.state.baseline = outbox.baseline; this.state.pending = outbox.pending;
        await this.save();
      }
      const conflicts = actions.filter(a => a.kind === 'conflict');
      if (conflicts.length || (!silent && skipped.length)) new ReportModal(this.app, 'Sync issues', [
        ...conflicts.map(a => `${a.path}: ${a.reason}`), ...skipped
      ]).open();
      const skippedCount = skipped.length ? `, ${skipped.length} with invalid YAML` : '';
      this.status.setText(`Hardcover: ${created} new, ${updated} updated${conflicts.length ? `, ${conflicts.length} conflicts` : ''}${skippedCount}`);
      if (!silent) new Notice(`${settings.demo ? 'Demo' : 'Hardcover'}: ${created} created, ${updated} updated, ${conflicts.length} conflicts${skippedCount}.`);
      if (settings.nextcloudEnabled && !settings.demo) await this.importHighlightsInternal(false);
    } catch (error) { this.fail(error); }
    finally { this.busy = false; }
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
  async importHighlights(): Promise<void> {
    if (this.busy) { new Notice('A Hardcover Sync operation is already running.'); return; }
    this.busy = true;
    try { await this.importHighlightsInternal(); } catch (error) { this.fail(error); }
    finally { this.busy = false; }
  }
  private async importHighlightsInternal(reportInvalidYaml = true): Promise<void> {
    if (this.config.demo) throw new Error('Demo mode does not contact Nextcloud.');
    const templatePath = this.config.templatePath ? vaultPath(this.config.templatePath) : '';
    const cloud = this.cloud(), notes = await this.notes(templatePath, this.config.excludedFolders);
    const issues = reportInvalidYaml ? invalidYamlReports(notes) : [];
    const linked = notes.filter(n => n.frontmatter.nextcloud_note_id !== undefined);
    let count = 0;
    for (const note of linked) {
      this.assertRunning(); const id = Number(note.frontmatter.nextcloud_note_id);
      if (!Number.isSafeInteger(id) || id < 1 || linked.filter(n => Number(n.frontmatter.nextcloud_note_id) === id).length !== 1) { issues.push(`${note.path}: invalid or duplicated Nextcloud note ID.`); continue; }
      try {
        const remote = await cloud.note(id); this.assertRunning();
        const file = this.app.vault.getAbstractFileByPath(note.path);
        if (!(file instanceof TFile)) throw new Error('Book note moved during import.');
        await this.app.vault.process(file, current => {
          if (Number(frontmatter(current).nextcloud_note_id) !== id) throw new Error('Nextcloud link changed during import.');
          return mergeHighlights(current, id, remote.content);
        }); count++;
      } catch (error) { issues.push(`${note.path}: ${error instanceof Error ? error.message : 'Import failed.'}`); }
    }
    if (issues.length) new ReportModal(this.app, 'Highlight import issues', issues).open();
    new Notice(`Nextcloud: ${count} linked notes refreshed${issues.length ? `, ${issues.length} issues` : ''}.`);
  }
  async linkHighlights(): Promise<void> {
    try {
      if (this.config.demo) throw new Error('Turn off demo mode before linking a live Nextcloud note.');
      const file = this.app.workspace.getActiveFile(); if (!file || file.extension !== 'md') throw new Error('Open a book note first.');
      if (this.config.excludedFolders.some(folder => isInFolder(file.path, folder))) {
        throw new Error('This book note is in an excluded folder.');
      }
      const fm = frontmatter(await this.app.vault.read(file));
      const url = this.config.metadataLayout.hardcover_url;
      const urlKey = url?.name?.trim() || this.config.fields.url;
      if (!fm[this.config.fields.id] && !canonicalUrl(fm[this.config.fields.url]) &&
        !(writesYaml(url?.placement ?? 'yaml') && canonicalUrl(fm[urlKey]))) {
        throw new Error('Link this note to Hardcover with a book ID or URL first.');
      }
      const notes = await this.cloud().list(); this.assertRunning();
      new CloudNotePicker(this.app, notes, id => {
        void this.app.fileManager.processFrontMatter(file, (current: Frontmatter) => { current.nextcloud_note_id = id; }).then(() => new Notice('Nextcloud note linked. Run Import linked Nextcloud highlights.')).catch(error => this.fail(error));
      }).open();
    } catch (error) { this.fail(error); }
  }
  reviewGoodreads(): void {
    const modal = new Modal(this.app); modal.contentEl.createEl('h2', { text: 'Goodreads update queue' });
    modal.contentEl.createEl('p', { text: 'These are proposed updates from Hardcover. Automatic browser posting is not implemented. Review and apply them on Goodreads; nothing is sent by this plugin.' });
    if (!this.state.pending.length) modal.contentEl.createEl('p', { text: 'No queued updates. Enable the queue in settings to collect changes on the next live sync.' });
    for (const job of this.state.pending) {
      const section = modal.contentEl.createDiv();
      section.createEl('a', { text: job.title, href: `https://www.goodreads.com/search?q=${encodeURIComponent(`${job.title} ${job.authors.join(' ')}`)}` });
      section.createEl('p', { text: `${job.shelf}; rating ${job.rating ?? 'unrated'}; finished ${job.finished ?? 'not set'}` });
      new Setting(section).addButton(button => button.setButtonText('Mark manually applied').onClick(() => {
        this.state.pending = this.state.pending.filter(item => JSON.stringify(item) !== JSON.stringify(job));
        void this.save().then(() => { modal.close(); this.reviewGoodreads(); }).catch(error => this.fail(error));
      }));
    }
    modal.open();
  }
}

class HardcoverSettings extends PluginSettingTab {
  constructor(app: App, private readonly plugin: HardcoverSync) { super(app, plugin); }
  refreshIfOpen(): void { if (this.containerEl.isConnected) this.display(); }
  private pickFolder(placeholder: string, include: (path: string) => boolean, choose: (path: string) => void): void {
    const folders = this.app.vault.getAllFolders().map(folder => folder.path).filter(include);
    folders.sort((a, b) => a.localeCompare(b));
    new VaultFolderPicker(this.app, placeholder, folders, choose).open();
  }
  display(): void {
    const el = this.containerEl; el.empty(); const settings = this.plugin.config;
    const save = () => { void this.plugin.save().catch(() => new Notice('Could not save Hardcover Sync settings.')); };
    new Setting(el).setName('Offline demo').setDesc('Use synthetic books. No Hardcover or Nextcloud requests and no Goodreads queue updates. Use a separate dev vault for demos.').addToggle(c => c.setValue(settings.demo).onChange(value => { settings.demo = value; save(); }));
    const connection = new Setting(el).setName('Hardcover connection').setClass('hardcover-sync-connection');
    const options = connection.settingEl.createDiv({ cls: 'hardcover-sync-connection-options' });
    const renderConnectionOptions = () => {
      options.empty();
      if (settings.authMethod === 'token') {
        new Setting(options).setName('Hardcover token')
          .setDesc('Select the personal API token you saved in Obsidian.')
          .addComponent(container => new SecretComponent(this.app, container).setValue(settings.tokenSecret).onChange(value => {
            settings.tokenSecret = value ?? '';
            save();
          }));
        return;
      }
      const connected = this.plugin.hardcoverConnected;
      new Setting(options).setName(connected ? 'Connected on this device' : 'Approve read access in your browser')
        .addButton(button => button.setButtonText(connected ? 'Disconnect' : 'Connect').onClick(() => {
          if (connected) void this.plugin.disconnectHardcover().then(() => this.refreshIfOpen());
          else void this.plugin.startHardcoverSignIn();
        }));
      const advanced = options.createEl('details', { cls: 'hardcover-sync-advanced-oauth' });
      advanced.createEl('summary', { text: 'Advanced OAuth settings' });
      const customClientLabel = 'Custom OAuth client ID (optional)';
      new Setting(advanced).setName(customClientLabel)
        .setDesc('Leave blank to use the built-in app. Enter an ID only if you registered your own Hardcover app.')
        .addText(control => {
          control.inputEl.setAttribute('aria-label', customClientLabel);
          control.setPlaceholder('Built-in client ID').setValue(settings.oauthClientId).setDisabled(connected).onChange(value => {
            settings.oauthClientId = value.trim();
            save();
          });
        });
    };
    connection.addDropdown(control => {
      control.selectEl.setAttribute('aria-label', 'Hardcover authentication method');
      control.addOption('oauth', 'Sign in with Hardcover').addOption('token', 'Personal API token')
        .setValue(settings.authMethod).onChange(value => {
          settings.authMethod = value === 'token' ? 'token' : 'oauth';
          save();
          renderConnectionOptions();
        });
    });
    renderConnectionOptions();
    new Setting(el).setName('Book folder')
      .setDesc('Create missing book notes and Reading lists.md here. Choose an existing folder or enter a new path.')
      .addText(control => {
        control.inputEl.setAttribute('aria-label', 'Book folder path');
        control.setValue(settings.folder).onChange(value => { settings.folder = value; save(); });
      })
      .addButton(button => button.setButtonText('Choose folder').onClick(() => {
        this.pickFolder('Choose the book folder', path =>
          !settings.excludedFolders.some(folder => isInFolder(path, folder)), path => {
          settings.folder = path;
          save();
          this.display();
        });
      }));
    const exclusions = new Setting(el).setName('Excluded folders').setClass('hardcover-sync-exclusions')
      .setDesc('Skip these folders and their subfolders. Elsewhere, existing book notes match by Hardcover ID or URL.')
      .addButton(button => button.setButtonText('Add folder').onClick(() => {
        const bookFolder = settings.folder.trim().replace(/\\/g, '/').replace(/\/+$/, '');
        this.pickFolder('Choose a folder to exclude', path =>
          !isInFolder(bookFolder, path) && !settings.excludedFolders.some(folder => isInFolder(path, folder)), path => {
          settings.excludedFolders = [...settings.excludedFolders, path];
          save();
          addExcludedFolder(path);
        });
      }));
    const excludedList = exclusions.settingEl.createEl('ul', {
      cls: 'hardcover-sync-excluded-folders',
      attr: { 'aria-label': 'Excluded folder paths' }
    });
    function addExcludedFolder(folder: string): void {
      const item = excludedList.createEl('li');
      item.createSpan({ cls: 'hardcover-sync-excluded-path', text: folder });
      const label = 'Remove exclusion for ' + folder;
      const remove = item.createEl('button', {
        cls: 'clickable-icon hardcover-sync-remove-exclusion',
        attr: { type: 'button', 'aria-label': label, title: label }
      });
      setIcon(remove, 'trash-2');
      remove.addEventListener('click', () => {
        settings.excludedFolders = settings.excludedFolders.filter(path => path !== folder);
        save();
        const nearby = item.nextElementSibling ?? item.previousElementSibling;
        item.remove();
        (nearby?.querySelector('button') ?? exclusions.controlEl.querySelector('button'))?.focus();
      });
    }
    for (const folder of settings.excludedFolders) addExcludedFolder(folder);
    new Setting(el).setName('Book template file')
      .setDesc('Vault-relative Markdown file for new notes. Leave blank for the built-in layout in plain Markdown mode.')
      .addText(control => control.setPlaceholder('Templates/Book.md').setValue(settings.templatePath).onChange(value => {
        settings.templatePath = value.trim();
        save();
      }));
    new Setting(el).setName('Book template engine')
      .setDesc('Plain Markdown copies the template. Templater runs its commands when creating the note.')
      .addDropdown(control => control.addOption('markdown', 'Plain Markdown').addOption('templater', 'Templater')
        .setValue(settings.templateEngine).onChange(value => {
          settings.templateEngine = value === 'templater' ? 'templater' : 'markdown';
          save();
        }));
    new Setting(el).setName('Poll while Obsidian is open').setDesc('Off by default. Manual sync is always available.').addToggle(c => c.setValue(settings.polling).onChange(value => { settings.polling = value; this.plugin.schedule(); save(); }));
    new Setting(el).setName('Polling interval (minutes)').setDesc('Minimum 5 minutes; polling stops when the plugin unloads.').addText(c => c.setValue(String(settings.intervalMinutes)).onChange(value => {
      const n = Number(value); if (Number.isFinite(n) && n >= 5) { settings.intervalMinutes = n; this.plugin.schedule(); save(); }
    }));
    new Setting(el).setName('Book metadata').setHeading()
      .setDesc(`The book ID stays in YAML as ${settings.fields.id}. Placeholder only keeps a field out of YAML and displays it wherever you add its placeholder.`);
    for (const field of Object.keys(BOOK_FIELDS) as BookField[]) {
      const current = settings.metadataLayout[field] ?? { placement: 'yaml' as const };
      new Setting(el).setName(BOOK_FIELDS[field])
        .setDesc(`<!-- hardcover-sync:field ${field} -->`)
        .addDropdown(control => control.addOption('yaml', 'YAML').addOption('body', 'Note body')
          .addOption('both', 'YAML and note body').addOption('off', 'Placeholder only')
          .setValue(current.placement).onChange(value => {
            settings.metadataLayout[field] = { ...settings.metadataLayout[field], placement: value as Placement };
            save();
          }))
        .addText(control => {
          control.inputEl.setAttribute('aria-label', BOOK_FIELDS[field] + ' YAML property name');
          control.setPlaceholder(legacyProperty(field, settings.fields)).setValue(current.name ?? '').onChange(value => {
            settings.metadataLayout[field] = { placement: 'yaml', ...settings.metadataLayout[field], name: value.trim() };
            save();
          });
        });
    }
    new Setting(el).setName('Nextcloud highlights').setDesc('Optional KOReader branch. Import only notes you explicitly link; physical books do not need this. The marked highlight section is refreshed from Nextcloud.').addToggle(c => c.setValue(settings.nextcloudEnabled).onChange(value => { settings.nextcloudEnabled = value; save(); }));
    for (const [key, label] of [['nextcloudHost', 'Nextcloud root URL'], ['nextcloudUsername', 'Nextcloud username']] as const) {
      new Setting(el).setName(label).addText(c => c.setValue(settings[key]).onChange(value => { settings[key] = value.trim(); save(); }));
    }
    new Setting(el).setName('Nextcloud app password').setDesc('Use a dedicated app password in Obsidian’s secret store.').addComponent(container => new SecretComponent(this.app, container).setValue(settings.nextcloudSecret).onChange(value => { settings.nextcloudSecret = value ?? ''; save(); }));
    new Setting(el).setName('Collect Goodreads updates').setDesc('Optional local review queue for status, rating, and finish date. Initial sync queues the current library. No automatic posting.').addToggle(c => c.setValue(settings.goodreadsQueue).onChange(value => { settings.goodreadsQueue = value; save(); }));
  }
}
