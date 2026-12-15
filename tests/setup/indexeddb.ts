// An in-memory IndexedDB for unit tests of the data layer. It must be installed before Dexie
// is imported, so it runs as a Vitest setup file. Performance is measured on real Chromium
// IndexedDB instead (docs/STORAGE.md §10).
import 'fake-indexeddb/auto';
