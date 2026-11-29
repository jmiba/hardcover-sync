import { type App, TFile, getFrontMatterInfo, parseYaml, stringifyYaml } from 'obsidian';
import { vaultPath } from './core.ts';
import type { Book, Frontmatter, Note } from './core.ts';
import { sameProperties } from './core.ts';
import { renderBookBody } from './book-layout.ts';
import type { BookOutput } from './book-layout.ts';
import type { TemplateBookContext } from './template-book.ts';

export type TemplateEngine = 'markdown' | 'templater';

interface TemplaterPlugin {
  settings: {
    trigger_on_file_creation?: boolean;
    ignore_folders_on_creation?: { folder: string }[];
  };
  templater: {
    create_new_note_from_template(template: TFile, folder: string, filename: string, open: boolean): Promise<TFile | undefined>;
  };
}

export function frontmatter(text: string): Frontmatter {
  const info = getFrontMatterInfo(text);
  return info.exists ? parseFrontmatter(info.frontmatter) : {};
}

function parseFrontmatter(yaml: string): Frontmatter {
  const parsed: unknown = parseYaml(yaml);
  if (parsed == null) return {};
  if (typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Frontmatter must be a YAML mapping.');
  return parsed as Frontmatter;
}

export function scanBookNote(path: string, text: string): Note {
  const info = getFrontMatterInfo(text);
  if (!info.exists) return { path, frontmatter: {}, body: text };
  try {
    return { path, frontmatter: parseFrontmatter(info.frontmatter), body: text.slice(info.contentStart) };
  } catch {
    return { path, frontmatter: {}, invalidFrontmatter: info.frontmatter };
  }
}

function getTemplater(app: App): TemplaterPlugin | undefined {
  // Obsidian has no public API for calling another community plugin.
  const registry: unknown = Reflect.get(app, 'plugins');
  if (!registry || typeof registry !== 'object') return;
  const getPlugin: unknown = Reflect.get(registry, 'getPlugin');
  if (typeof getPlugin !== 'function') return;
  const plugin = Reflect.apply(getPlugin, registry, ['templater-obsidian']) as Partial<TemplaterPlugin> | undefined;
  if (plugin == null) return;
  if (!plugin.settings || typeof plugin.templater?.create_new_note_from_template !== 'function')
    throw new Error('The installed Templater version is incompatible with Hardcover Sync.');
  return plugin as TemplaterPlugin;
}

function checkAutomaticTemplater(app: App, plugin: TemplaterPlugin, folder: string): void {
  const local: unknown = app.loadLocalStorage('templater-local-settings');
  const trigger: unknown = local && typeof local === 'object' ? Reflect.get(local, 'trigger_on_file_creation') : undefined;
  if (!(typeof trigger === 'boolean' ? trigger : plugin.settings.trigger_on_file_creation)) return;
  const excluded = plugin.settings.ignore_folders_on_creation?.some(entry => {
    if (typeof entry?.folder !== 'string') return false;
    const path = entry.folder.replace(/\\/g, '/').replace(/\/+$/, '');
    return !!path && (folder === path || folder.startsWith(path + '/'));
  });
  if (!excluded) {
    throw new Error(`In Templater settings, add “${folder}” to Excluded folders or turn off its new-file trigger. Hardcover Sync applies the selected template itself.`);
  }
}

export function bookNoteBody(text: string): string {
  const info = getFrontMatterInfo(text);
  return text.slice(info.exists ? info.contentStart : 0);
}

export function renderBookNote(text: string, output: BookOutput, remove: string[] = []): string {
  const { properties } = output;
  const original = frontmatter(text);
  const body = bookNoteBody(text);
  const updatedBody = renderBookBody(body, output);
  if (!remove.some(name => Object.hasOwn(original, name)) && sameProperties(original, properties)) {
    return text.slice(0, text.length - body.length) + updatedBody;
  }
  const merged = { ...original, ...properties };
  for (const name of remove) delete merged[name];
  return `---\n${stringifyYaml(merged)}---\n${updatedBody}`;
}

// @lat: [[sync#Book templates]]
export async function prepareBookTemplate(
  app: App, path: string, engine: TemplateEngine, folder: string, context: TemplateBookContext
) {
  if (!path) {
    if (engine === 'templater') throw new Error('Choose a Markdown book template file to use Templater.');
    return undefined;
  }
  const template = app.vault.getFileByPath(vaultPath(path));
  if (!template || template.extension !== 'md') throw new Error('Choose an existing Markdown book template file.');
  const templater = getTemplater(app);
  if (templater) checkAutomaticTemplater(app, templater, folder);
  if (engine === 'templater') {
    if (!templater) throw new Error('Enable the Templater community plugin to use this template engine.');
    return async (destination: string, book: Book, output: BookOutput, remove: string[]) => {
      if (await app.vault.adapter.exists(destination)) throw new Error(`The book note destination already exists: ${destination}`);
      const filename = destination.slice(folder.length + 1, -3);
      const file = await context.run(book, template.path, destination, () =>
        templater.templater.create_new_note_from_template(template, folder, filename, false)
      );
      if (!(file instanceof TFile) || app.vault.getFileByPath(file.path) !== file)
        throw new Error(`Templater could not create ${destination}. Check the template for errors.`);
      try {
        await app.vault.process(file, text => renderBookNote(text, output, remove));
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`Templater created ${file.path}, but Hardcover could not fill it. ${detail} Add the Hardcover book ID before retrying.`);
      }
    };
  }
  const text = await app.vault.read(template);
  if (/<%/.test(text)) throw new Error('The book template contains Templater commands. Select the Templater engine to run them.');
  frontmatter(text);
  return async (destination: string, _book: Book, output: BookOutput, remove: string[]) => {
    await app.vault.create(destination, renderBookNote(text, output, remove));
  };
}
