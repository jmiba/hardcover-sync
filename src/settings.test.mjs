import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

// Exercise the real settings class with both host APIs, without an Obsidian process.
const code = buildSync({ entryPoints: ['src/settings.ts'], bundle: true, platform: 'node', format: 'cjs',
  external: ['obsidian'], write: false }).outputFiles[0].text;

function host() {
  const rows = [];
  class Element {
    isConnected = true;
    children = [];
    setAttribute() {}
    empty() { this.children.length = 0; }
    createDiv(options) { return this.createEl('div', options); }
    createEl(tag, { cls } = {}) {
      const child = new Element();
      child.cls = cls;
      this.children.push(child);
      return child;
    }
    createSpan(options) { return this.createEl('span', options); }
    querySelector(selector) { return this.children.find(child => `:scope > .${child.cls}` === selector) ?? null; }
    addEventListener() {}
  }
  class Control {
    inputEl = new Element();
    selectEl = new Element();
    options = {};
    setValue(value) { this.value = value; return this; }
    setPlaceholder() { return this; }
    setDisabled() { return this; }
    setButtonText(value) { this.label = value; return this; }
    addOption(value, label) { this.options[value] = label; return this; }
    onChange(change) { this.change = change; return this; }
    onClick(click) { this.click = click; return this; }
  }
  class Setting {
    settingEl = new Element();
    controlEl = new Element();
    controls = [];
    constructor(container) { container?.children.push(this.settingEl); rows.push(this); }
    setName(name) { this.name = name; return this; }
    setDesc(desc) { this.desc = desc; return this; }
    setClass() { return this; }
    setHeading() { return this; }
    addControl(callback) { const control = new Control(); this.controls.push(control); callback(control); return this; }
    addText(callback) { return this.addControl(callback); }
    addDropdown(callback) { return this.addControl(callback); }
    addToggle(callback) { return this.addControl(callback); }
    addButton(callback) { return this.addControl(callback); }
    addComponent(callback) { callback(new Element()); return this; }
  }
  class PluginSettingTab {
    constructor(app) {
      this.app = app;
      this.containerEl = new Element();
      this.containerEl.empty = () => { rows.length = 0; };
    }
  }
  let modern = false;
  const module = { exports: {} };
  const context = { module, require: name => {
    assert.equal(name, 'obsidian');
    return { App: class {}, FuzzySuggestModal: class {}, PluginSettingTab, Setting, SecretComponent: Control,
      Notice: class {}, requireApiVersion: version => {
        assert.equal(version, '1.13.0');
        return modern;
      }, setIcon() {} };
  } };
  vm.runInNewContext(code, context);
  let saves = 0, schedules = 0, updates = 0;
  const plugin = { config: { authMethod: 'oauth', oauthClientId: '', tokenSecret: 'token-name', folder: 'Books', excludedFolders: [],
    templatePath: '', templateEngine: 'markdown', polling: false, intervalMinutes: 30,
    readingWriteback: { rating: false, status: false },
    fields: { id: 'hardcover_id', url: 'hardcover_url' }, metadataLayout: {} }, hardcoverConnected: false,
    setSyncBack(value) { for (const field of ['rating', 'status', 'progressPages', 'started', 'finished']) this.config.readingWriteback[field] = value; },
    save: async () => { saves++; }, schedule: () => { schedules++; } };
  const tab = new module.exports.HardcoverSettings({ vault: {
    getAllFolders() { throw new Error('Indexing definitions must not enumerate files.'); }
  } }, plugin);
  function modernRender() {
    rows.length = 0;
    for (const definition of tab.getSettingDefinitions()) {
      if (definition.type === 'group') {
        new Setting().setName(definition.heading).setHeading();
        for (const item of definition.items) render(item);
      } else render(definition);
    }
  }
  function render(definition) {
    const setting = new Setting().setName(definition.name);
    definition.render?.(setting);
  }
  return { tab, plugin, rows, modernRender, counts: () => ({ saves, schedules, updates }),
    enableModern(refresh = modernRender) { modern = true; tab.update = () => { updates++; refresh(); }; } };
}

test('settings definitions are cheap to index and expose connection and per-field search terms', () => {
  const h = host();
  const definitions = h.tab.getSettingDefinitions();
  assert.equal(h.rows.length, 0);
  assert.ok(definitions.find(item => item.name === 'Hardcover connection').aliases.includes('Custom OAuth client ID'));
  assert.ok(definitions.find(item => item.name === 'Review section heading').aliases.includes('Review heading'));
  const metadata = definitions.find(item => item.heading === 'Book metadata');
  assert.ok(metadata.items.find(item => item.name === 'Genres').aliases.includes('hardcover_genres'));
  assert.ok(metadata.items.find(item => item.name === 'Description').aliases.includes('Description YAML property name'));
  assert.ok(!metadata.items.some(item => item.name === 'Starred' || item.aliases?.includes('hardcover_starred')));
});

// @lat: [[lat.md/development#Development#Validation#Review heading settings tests]]
test('review heading settings persist valid text and retain the last valid heading after invalid input on both hosts', () => {
  for (const modern of [false, true]) {
    const h = host();
    if (modern) h.modernRender(); else h.tab.display();
    const control = h.rows.find(row => row.name === 'Review section heading').controls[0];
    assert.equal(control.value, 'My review');
    control.change('  Meine   Rezension ');
    assert.equal(h.plugin.config.reviewHeading, 'Meine Rezension');
    assert.equal(h.counts().saves, 1);
    for (const invalid of ['## Falsch', 'My notes', 'Two\nLines']) control.change(invalid);
    assert.equal(h.plugin.config.reviewHeading, 'Meine Rezension');
    assert.equal(h.counts().saves, 1);
    control.change('');
    assert.equal(h.plugin.config.reviewHeading, 'My review');
    assert.equal(h.counts().saves, 2);
  }
});

test('legacy and modern settings render the same controls and use the correct refresh API', () => {
  const h = host();
  const savedStarred = { placement: 'both', name: 'legacy_starred' };
  h.plugin.config.metadataLayout.hardcover_starred = savedStarred;
  h.tab.display();
  assert.ok(!h.rows.some(row => row.name === 'Starred'));
  const legacy = h.rows.filter(row => row.name !== 'Book metadata').map(row => [row.name, row.controls.length]);
  h.modernRender();
  assert.ok(!h.rows.some(row => row.name === 'Starred'));
  const modern = h.rows.filter(row => !['Book metadata', 'Field placement'].includes(row.name)).map(row => [row.name, row.controls.length]);
  assert.deepEqual(modern, legacy);
  h.tab.refreshIfOpen();
  assert.equal(h.counts().updates, 0);
  h.enableModern();
  h.tab.refreshIfOpen();
  assert.equal(h.counts().updates, 1);
  assert.equal(h.plugin.config.metadataLayout.hardcover_starred, savedStarred);
  assert.deepEqual(savedStarred, { placement: 'both', name: 'legacy_starred' });
  assert.equal(h.counts().saves, 0);
});

test('repeated review toggles refresh the connection and exclusions in place on reused settings rows', () => {
  const h = host();
  h.plugin.config.excludedFolders = ['Templates'];
  h.plugin.hardcoverConnected = true;
  h.modernRender();
  const connection = h.rows.find(row => row.name === 'Hardcover connection');
  const exclusions = h.rows.find(row => row.name === 'Excluded folders');
  h.enableModern(() => {
    const definitions = h.tab.getSettingDefinitions();
    for (const row of [connection, exclusions]) {
      row.controls.length = 0;
      definitions.find(definition => definition.name === row.name).render(row);
    }
  });
  const toggle = h.rows.find(row => row.name === 'Publish reviews').controls[0];
  for (const value of [true, false, true]) toggle.change(value);
  assert.equal(h.counts().updates, 3);
  assert.equal(h.plugin.config.reviewPublishing, true);
  assert.equal(connection.settingEl.children.length, 1);
  assert.equal(connection.settingEl.children[0].children.length, 2);
  assert.equal(exclusions.settingEl.children.length, 1);
  assert.equal(exclusions.settingEl.children[0].children.length, 1);
});

test('search-rendered metadata controls preserve placement when renaming and persist polling changes', () => {
  const h = host();
  h.modernRender();
  const genres = h.rows.find(row => row.name === 'Genres');
  genres.controls[0].change('both');
  genres.controls[1].change(' categories ');
  assert.equal(h.plugin.config.metadataLayout.hardcover_genres.placement, 'both');
  assert.equal(h.plugin.config.metadataLayout.hardcover_genres.name, 'categories');
  h.rows.find(row => row.name === 'Poll while Obsidian is open').controls[0].change(true);
  const interval = h.rows.find(row => row.name === 'Polling interval (minutes)').controls[0];
  interval.change('4');
  assert.equal(h.plugin.config.intervalMinutes, 30);
  interval.change('10');
  assert.equal(h.plugin.config.intervalMinutes, 10);
  assert.equal(h.plugin.config.polling, true);
  assert.equal(h.counts().saves, 4);
  assert.equal(h.counts().schedules, 2);
});

// @lat: [[lat.md/development#Development#Validation#Reading field settings tests]]
test('one sync-back toggle controls all five fields on both supported settings hosts', () => {
  for (const modern of [false, true]) {
    const h = host();
    if (modern) h.modernRender(); else h.tab.display();
    const row = h.rows.find(row => row.name === 'Sync back to Hardcover');
    assert.ok(row);
    assert.equal(h.rows.some(row => /both ways/.test(row.name)), false);
    const control = row.controls[0];
    assert.equal(control.value, false);
    control.change(true);
    for (const value of Object.values(h.plugin.config.readingWriteback)) assert.equal(value, true);
    control.change(false);
    for (const value of Object.values(h.plugin.config.readingWriteback)) assert.equal(value, false);
    assert.equal(h.counts().saves, 2);
  }
});

test('a legacy partial sync-back selection stays unchanged until the unified switch is changed', () => {
  const h = host();
  h.plugin.config.readingWriteback.rating = true;
  const definitions = h.tab.getSettingDefinitions();
  const row = definitions.find(row => row.name === 'Sync back to Hardcover');
  assert.ok(row.desc.includes('Your saved selection covers rating.'));
  assert.equal(h.plugin.config.readingWriteback.status, false);
  assert.equal(h.counts().saves, 0);
  h.tab.display();
  const control = h.rows.find(row => row.name === 'Sync back to Hardcover').controls[0];
  assert.equal(control.value, true);
  control.change(false);
  control.change(true);
  assert.ok(Object.values(h.plugin.config.readingWriteback).every(Boolean));
});
