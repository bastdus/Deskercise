/** JavaScript files a page loads before its first render: its entry script and module preloads. */
export function initialScripts(html: string): string[] {
  const paths = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"/g)) {
    paths.add(match[1] ?? '');
  }
  for (const match of html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+\.js)"/g)) {
    paths.add(match[1] ?? '');
  }
  return [...paths].filter(Boolean).map((path) => path.replace(/^\//, ''));
}

/** Gzip budgets in bytes for the initial JavaScript of each page (docs/ARCHITECTURE.md §8). */
export const PAGE_BUDGETS: Readonly<Record<string, number>> = {
  popup: 120 * 1024,
};
