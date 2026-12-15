import { describe, expect, it } from 'vitest';
import { browserLabel, formatDiagnostics } from './diagnostics';

describe('diagnostics', () => {
  it('formats facts without personal data', () => {
    const text = formatDiagnostics({
      appVersion: '0.1.0',
      browser: 'Chrome 144',
      diagnosis: 'broken',
      safeMode: true,
      mirrorAvailable: true,
      pageError: 'UnknownError',
      persisted: false,
      usageBytes: 25 * 1_048_576,
      quotaBytes: undefined,
      at: '2026-12-15T10:00:00.000Z',
    });
    expect(text).toBe(
      [
        'Deskercise diagnostics',
        'version: 0.1.0',
        'browser: Chrome 144',
        'diagnosis: broken',
        'safe mode: yes',
        'saved copy available: yes',
        'page error: UnknownError',
        'persistent storage: no',
        'storage used: 25 MB of unknown',
        'at: 2026-12-15T10:00:00.000Z',
      ].join('\n'),
    );
  });

  it('defaults unknown values', () => {
    const text = formatDiagnostics({
      appVersion: '0.1.0',
      browser: 'unknown',
      diagnosis: 'unknown',
      safeMode: false,
      mirrorAvailable: false,
      at: 'x',
    });
    expect(text).toContain('page error: none');
    expect(text).toContain('persistent storage: unknown');
  });

  it.each([
    ['Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/144.0.0.0 Safari/537.36', 'Chrome 144'],
    ['Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0', 'Edge 144'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox 140'],
    ['Something else', 'unknown'],
  ])('names the browser for %s', (userAgent, expected) => {
    expect(browserLabel(userAgent)).toBe(expected);
  });
});
