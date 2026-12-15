import { describe, expect, it } from 'vitest';
import { initialScripts } from './bundle';

describe('initial scripts', () => {
  it('lists the entry script and module preloads, without styles or duplicates', () => {
    const html = `
      <script type="module" crossorigin src="/chunks/popup-1.js"></script>
      <link rel="modulepreload" crossorigin href="/chunks/shared-2.js">
      <link rel="modulepreload" crossorigin href="/chunks/shared-2.js">
      <link rel="stylesheet" crossorigin href="/assets/shared.css">`;
    expect(initialScripts(html)).toEqual(['chunks/popup-1.js', 'chunks/shared-2.js']);
  });
});
