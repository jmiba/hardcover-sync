// Synthetic records for unit tests; never imported by the plugin.
import type { Book, BookCatalog } from './core.ts';
const emptyCatalog: BookCatalog = {
  subtitle: null, description: null, pages: null, releaseDate: null,
  releaseYear: null, coverUrl: null, genres: []
};
export const TEST_BOOKS: Book[] = [
  { id: 900000001, title: 'The Lantern Library (demo)', slug: 'demo-lantern-library', authors: ['Example Author'], status: 3, rating: 4.5, starred: true, dateAdded: '2026-10-20', started: '2026-11-01', finished: '2026-11-20', progressPages: 240,
    catalog: { ...emptyCatalog, subtitle: 'A Library After Dark', description: 'A librarian discovers a second collection visible only by lantern light.', pages: 240, releaseDate: '2020-03-12', releaseYear: 2020, genres: ['Fantasy', 'Mystery'] } },
  { id: 900000002, title: 'A Walk in Paper Gardens (demo)', slug: 'demo-paper-gardens', authors: ['Sample Writer'], status: 2, rating: null, starred: false, dateAdded: '2026-11-10', started: '2026-11-21', finished: null, progressPages: 42, catalog: emptyCatalog },
  { id: 900000003, title: 'An Unread Atlas (demo)', slug: 'demo-unread-atlas', authors: ['Fictional Person'], status: 1, rating: null, starred: false, dateAdded: '2026-11-22', started: null, finished: null, progressPages: null, catalog: emptyCatalog }
];
