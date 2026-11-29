import { bookFieldPlaceholder } from './book-layout.ts';
import type { SlotField } from './book-layout.ts';
import type { Book } from './core.ts';
import { STATUSES, bookUrl } from './core.ts';

export interface TemplateFiles {
  template_file?: { path: string };
  target_file?: { path: string };
}

export type TemplateBook = Book & {
  url: string;
  statusName: string;
  field: (field: SlotField) => string;
};

interface TemplateRun {
  book: Book;
  templatePath: string;
  targetPath: string;
  targetFile?: TemplateFiles['target_file'];
}

// @lat: [[sync#Templater book data]]
export class TemplateBookContext {
  private active?: TemplateRun;

  async run<T>(book: Book, templatePath: string, targetPath: string, create: () => Promise<T>): Promise<T> {
    if (this.active) throw new Error('Hardcover is already creating a book from a Templater template.');
    this.active = { book, templatePath, targetPath };
    try {
      return await create();
    } finally {
      this.active = undefined;
    }
  }

  get(config: TemplateFiles | undefined): TemplateBook {
    const run = this.active;
    const target = config?.target_file;
    if (!run || config?.template_file?.path !== run.templatePath || !target ||
      (run.targetFile ? target !== run.targetFile : target.path !== run.targetPath)) {
      throw new Error('Hardcover book data is available only while Hardcover Sync is creating this note. Pass tp.config to getTemplateBook.');
    }
    run.targetFile = target;
    return {
      ...structuredClone(run.book),
      url: bookUrl(run.book),
      statusName: STATUSES[run.book.status] ?? `status-${run.book.status}`,
      field: bookFieldPlaceholder
    };
  }
}
