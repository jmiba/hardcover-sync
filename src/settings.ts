import { App, FuzzySuggestModal, Notice, PluginSettingTab, requireApiVersion, SecretComponent, Setting, setIcon } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import type HardcoverSync from './main.ts';
import { isInFolder } from './core.ts';
import { BOOK_FIELDS, legacyProperty } from './book-layout.ts';
import type { BookField, Placement } from './book-layout.ts';
import { DEFAULT_REVIEW_HEADING, reviewHeadingText } from './review-heading.ts';
import { READING_FIELDS, READING_LABELS, READING_MAPPING } from './reading-sync.ts';

interface SettingsRow {
  name: string;
  desc?: string;
  aliases?: string[];
  render: (setting: Setting) => void;
}

export class VaultFolderPicker extends FuzzySuggestModal<string> {
  constructor(app: App, placeholder: string, private readonly folders: string[], private readonly choose: (path: string) => void) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getItems(): string[] { return this.folders; }
  getItemText(path: string): string { return path; }
  onChooseItem(path: string): void { this.choose(path); }
}

// @lat: [[sync#Searchable settings]]
export class HardcoverSettings extends PluginSettingTab {
  constructor(app: App, private readonly plugin: HardcoverSync) { super(app, plugin); }

  refreshIfOpen(): void {
    if (!this.containerEl.isConnected) return;
    if (requireApiVersion('1.13.0')) this.update();
    else this.renderLegacy();
  }

  private save(): void {
    void this.plugin.save().catch(() => new Notice('Could not save Hardcover Sync settings.'));
  }

  private pickFolder(placeholder: string, include: (path: string) => boolean, choose: (path: string) => void): void {
    const folders = this.app.vault.getAllFolders().map(folder => folder.path).filter(include);
    folders.sort((a, b) => a.localeCompare(b));
    new VaultFolderPicker(this.app, placeholder, folders, choose).open();
  }

  private connection(setting: Setting): void {
    const settings = this.plugin.config;
    setting.setClass('hardcover-sync-connection');
    const options = setting.settingEl.querySelector<HTMLElement>(':scope > .hardcover-sync-connection-options')
      ?? setting.settingEl.createDiv({ cls: 'hardcover-sync-connection-options' });
    const renderOptions = () => {
      options.empty();
      if (settings.authMethod === 'token') {
        new Setting(options).setName('Hardcover token')
          .setDesc('Select the personal API token you saved in Obsidian.')
          .addComponent(container => new SecretComponent(this.app, container).setValue(settings.tokenSecret).onChange(value => {
            settings.tokenSecret = value ?? '';
            this.save();
          }));
        return;
      }
      const connected = this.plugin.hardcoverConnected;
      const readingWriteback = READING_FIELDS.some(field => settings.readingWriteback?.[field] === true);
      const connection = connected ? 'Connected on this device' : settings.reviewPublishing
        ? 'Approve library and review access in your browser' : readingWriteback
          ? 'Approve library write access in your browser' : 'Approve read access in your browser';
      new Setting(options).setName(connection)
        .setDesc(connected && readingWriteback && !this.plugin.hardcoverReadingAuthorized
          ? 'Disconnect and reconnect to approve reading field write-back.' : '')
        .addButton(button => button.setButtonText(connected ? 'Disconnect' : 'Connect').onClick(() => {
          if (connected) void this.plugin.disconnectHardcover().then(() => this.refreshIfOpen());
          else void this.plugin.startHardcoverSignIn();
        }));
      const advanced = options.createEl('details', { cls: 'hardcover-sync-advanced-oauth' });
      advanced.createEl('summary', { text: 'Advanced OAuth settings' });
      const label = 'Custom OAuth client ID (optional)';
      new Setting(advanced).setName(label)
        .setDesc('Leave blank to use the built-in app. Enter an ID only if you registered your own Hardcover app.')
        .addText(control => {
          control.inputEl.setAttribute('aria-label', label);
          control.setPlaceholder('Built-in client ID').setValue(settings.oauthClientId).setDisabled(connected).onChange(value => {
            settings.oauthClientId = value.trim();
            this.save();
          });
        });
    };
    setting.addDropdown(control => {
      control.selectEl.setAttribute('aria-label', 'Hardcover authentication method');
      control.addOption('oauth', 'Sign in with Hardcover').addOption('token', 'Personal API token')
        .setValue(settings.authMethod).onChange(value => {
          settings.authMethod = value === 'token' ? 'token' : 'oauth';
          this.save();
          renderOptions();
        });
    });
    renderOptions();
  }

  private exclusions(setting: Setting): void {
    const settings = this.plugin.config;
    setting.setClass('hardcover-sync-exclusions').addButton(button => button.setButtonText('Add folder').onClick(() => {
      const bookFolder = settings.folder.trim().replace(/\\/g, '/').replace(/\/+$/, '');
      this.pickFolder('Choose a folder to exclude', path =>
        !isInFolder(bookFolder, path) && !settings.excludedFolders.some(folder => isInFolder(path, folder)), path => {
        settings.excludedFolders = [...settings.excludedFolders, path];
        this.save();
        addFolder(path);
      });
    }));
    const list = setting.settingEl.querySelector<HTMLElement>(':scope > .hardcover-sync-excluded-folders')
      ?? setting.settingEl.createEl('ul', {
        cls: 'hardcover-sync-excluded-folders', attr: { 'aria-label': 'Excluded folder paths' }
      });
    list.empty();
    const addFolder = (folder: string): void => {
      const item = list.createEl('li');
      item.createSpan({ cls: 'hardcover-sync-excluded-path', text: folder });
      const label = 'Remove exclusion for ' + folder;
      const remove = item.createEl('button', {
        cls: 'clickable-icon hardcover-sync-remove-exclusion',
        attr: { type: 'button', 'aria-label': label, title: label }
      });
      setIcon(remove, 'trash-2');
      remove.addEventListener('click', () => {
        settings.excludedFolders = settings.excludedFolders.filter(path => path !== folder);
        this.save();
        const nearby = item.nextElementSibling ?? item.previousElementSibling;
        item.remove();
        (nearby?.querySelector('button') ?? setting.controlEl.querySelector('button'))?.focus();
      });
    };
    for (const folder of settings.excludedFolders) addFolder(folder);
  }

  private rows(): { general: SettingsRow[]; metadata: SettingsRow[] } {
    const settings = this.plugin.config;
    const enabled = READING_FIELDS.filter(field => settings.readingWriteback?.[field] === true);
    const legacy = enabled.length > 0 && enabled.length < READING_FIELDS.length
      ? ` Your saved selection covers ${enabled.map(field => READING_LABELS[field]).join(', ')}. Turn this off and on to include all five fields.` : '';
    return {
      general: [
        {
          name: 'Sync back to Hardcover',
          desc: 'Off by default. Send edits to rating, status, page progress, date started and date finished during manual sync and polling. Edit mapped YAML properties. Library write access is required; conflicts need a choice.' + legacy,
          aliases: ['Write-back', 'Bidirectional sync', ...Object.values(READING_MAPPING)],
          render: (setting: Setting) => { setting.addToggle(control => control.setValue(enabled.length > 0).onChange(value => {
            this.plugin.setSyncBack(value);
            this.save(); this.refreshIfOpen();
          })); }
        },
        { name: 'Hardcover connection', aliases: ['Sign in', 'Connect', 'Disconnect', 'Hardcover token', 'Personal API token', 'Custom OAuth client ID'],
          render: setting => this.connection(setting) },
        { name: 'Import reviews', desc: 'Copy your Hardcover reviews into review sections during sync. Local edits are preserved.',
          render: setting => { setting.addToggle(control => control.setValue(settings.reviewImport === true).onChange(value => {
            settings.reviewImport = value;
            this.save();
          })); } },
        { name: 'Review section heading', desc: 'Heading text without ##, used for import, publishing, and new built-in notes. Blank uses My review. Existing My review and Review sections remain compatible.',
          aliases: ['Review heading', 'My review'], render: setting => {
            setting.addText(control => {
              control.inputEl.setAttribute('aria-label', 'Review section heading');
              control.setPlaceholder(DEFAULT_REVIEW_HEADING).setValue(settings.reviewHeading ?? DEFAULT_REVIEW_HEADING).onChange(value => {
                try {
                  settings.reviewHeading = reviewHeadingText(value);
                  control.inputEl.setAttribute('aria-invalid', 'false');
                  this.save();
                } catch (error) {
                  control.inputEl.setAttribute('aria-invalid', 'true');
                  new Notice((error as Error).message);
                }
              });
            });
          } },
        { name: 'Publish reviews', desc: 'Enable manual review publishing. Reconnect browser sign-in to change permissions, or select a token with library and review write access.',
          aliases: ['Publish review to Hardcover', 'Write access'], render: setting => {
            setting.addToggle(control => control.setValue(settings.reviewPublishing === true).onChange(value => {
              settings.reviewPublishing = value;
              this.save();
              this.refreshIfOpen();
            }));
          } },
        { name: 'Book folder', desc: 'Create missing book notes and Reading lists.md here. Choose an existing folder or enter a new path.',
          render: setting => {
            setting.addText(control => {
              control.inputEl.setAttribute('aria-label', 'Book folder path');
              control.setValue(settings.folder).onChange(value => { settings.folder = value; this.save(); });
            }).addButton(button => button.setButtonText('Choose folder').onClick(() => {
              this.pickFolder('Choose the book folder', path => !settings.excludedFolders.some(folder => isInFolder(path, folder)), path => {
                settings.folder = path;
                this.save();
                this.refreshIfOpen();
              });
            }));
          } },
        { name: 'Excluded folders', desc: 'Skip these folders and their subfolders. Elsewhere, existing book notes match by Hardcover ID or URL.',
          render: setting => this.exclusions(setting) },
        { name: 'Book template file', desc: 'Vault-relative Markdown file for new notes. Leave blank for the built-in layout in plain Markdown mode.',
          render: setting => { setting.addText(control => control.setPlaceholder('Templates/Book.md').setValue(settings.templatePath).onChange(value => {
            settings.templatePath = value.trim(); this.save();
          })); } },
        { name: 'Book template engine', desc: 'Plain Markdown copies the template. Templater runs its commands when creating the note.', aliases: ['Templater'],
          render: setting => { setting.addDropdown(control => control.addOption('markdown', 'Plain Markdown').addOption('templater', 'Templater')
            .setValue(settings.templateEngine).onChange(value => {
              settings.templateEngine = value === 'templater' ? 'templater' : 'markdown'; this.save();
            })); } },
        { name: 'Poll while Obsidian is open', desc: 'Off by default. Manual sync is always available.', aliases: ['Automatic sync'],
          render: setting => { setting.addToggle(control => control.setValue(settings.polling).onChange(value => {
            settings.polling = value; this.plugin.schedule(); this.save();
          })); } },
        { name: 'Polling interval (minutes)', desc: 'Minimum 5 minutes; polling stops when the plugin unloads.',
          render: setting => { setting.addText(control => control.setValue(String(settings.intervalMinutes)).onChange(value => {
            const n = Number(value);
            if (Number.isFinite(n) && n >= 5) { settings.intervalMinutes = n; this.plugin.schedule(); this.save(); }
          })); } }
      ],
      // Starred's purpose in Hardcover's interface is unverified. Keep legacy mappings without offering the field.
      metadata: (Object.keys(BOOK_FIELDS) as BookField[]).filter(field => field !== 'hardcover_starred').map(field => ({
        name: BOOK_FIELDS[field], desc: `<!-- hardcover-sync:field ${field} -->`,
        aliases: [field, BOOK_FIELDS[field] + ' YAML property name'],
        render: setting => {
          const current = settings.metadataLayout[field] ?? { placement: 'yaml' as const };
          setting.addDropdown(control => control.addOption('yaml', 'YAML').addOption('body', 'Note body')
            .addOption('both', 'YAML and note body').addOption('off', 'Placeholder only')
            .setValue(current.placement).onChange(value => {
              settings.metadataLayout[field] = { ...settings.metadataLayout[field], placement: value as Placement }; this.save();
            })).addText(control => {
            control.inputEl.setAttribute('aria-label', BOOK_FIELDS[field] + ' YAML property name');
            control.setPlaceholder(legacyProperty(field, settings.fields)).setValue(current.name ?? '').onChange(value => {
              settings.metadataLayout[field] = { placement: 'yaml', ...settings.metadataLayout[field], name: value.trim() }; this.save();
            });
          });
        }
      }))
    };
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const { general, metadata } = this.rows();
    return [...general, { type: 'group', heading: 'Book metadata', items: [
      { name: 'Field placement', desc: this.metadataDescription() }, ...metadata
    ] }];
  }

  private metadataDescription(): string {
    return `The book ID stays in YAML as ${this.plugin.config.fields.id}. Placeholder only keeps a field out of YAML and displays it wherever you add its placeholder.`;
  }

  // Obsidian before 1.13 calls this fallback; newer versions use the definitions above.
  display(): void { this.renderLegacy(); }

  private renderLegacy(): void {
    const el = this.containerEl; el.empty();
    const { general, metadata } = this.rows();
    const render = (row: SettingsRow) => {
      const setting = new Setting(el).setName(row.name);
      if (row.desc) setting.setDesc(row.desc);
      row.render(setting);
    };
    general.forEach(render);
    new Setting(el).setName('Book metadata').setHeading().setDesc(this.metadataDescription());
    metadata.forEach(render);
  }
}
