/**
 * Render assets/icon.svg to the PNG sizes the browser stores require (public/icon/<size>.png).
 * Uses the Chromium that Playwright already installs for E2E tests, so no image library is
 * needed. Run with `pnpm gen:icons` after editing the SVG.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const SIZES = [16, 32, 48, 96, 128] as const;
const root = resolve(import.meta.dirname, '..');

const svg = await readFile(resolve(root, 'assets/icon.svg'), 'utf8');
await mkdir(resolve(root, 'public/icon'), { recursive: true });

const browser = await chromium.launch();
try {
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<html><body style="margin:0;background:transparent"><div id="icon" style="width:${size}px;height:${size}px">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div></body></html>`,
    );
    await page.locator('#icon').screenshot({ path: resolve(root, `public/icon/${size}.png`), omitBackground: true });
    await page.close();
    console.log(`public/icon/${size}.png`);
  }
} finally {
  await browser.close();
}
