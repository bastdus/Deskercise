import type { Diagnosis } from './consistency';

/** Facts about the extension's state, without any personal data (docs/STORAGE.md §7.4). */
export interface DiagnosticsInput {
  appVersion: string;
  /** Browser name and major version, e.g. "Chrome 144". */
  browser: string;
  diagnosis: Diagnosis | 'unknown';
  safeMode: boolean;
  mirrorAvailable: boolean;
  /** Error name seen by the page, e.g. "UnknownError" (never the message, which may hold paths). */
  pageError?: string | undefined;
  persisted?: boolean | undefined;
  usageBytes?: number | undefined;
  quotaBytes?: number | undefined;
  /** ISO date and time of the report. */
  at: string;
}

const megabytes = (bytes: number | undefined) =>
  bytes === undefined ? 'unknown' : `${Math.round(bytes / 1_048_576)} MB`;
const flag = (value: boolean | undefined) => (value === undefined ? 'unknown' : value ? 'yes' : 'no');

/** Plain text to paste into a bug report. */
export function formatDiagnostics(input: DiagnosticsInput): string {
  return [
    'Deskercise diagnostics',
    `version: ${input.appVersion}`,
    `browser: ${input.browser}`,
    `diagnosis: ${input.diagnosis}`,
    `safe mode: ${flag(input.safeMode)}`,
    `saved copy available: ${flag(input.mirrorAvailable)}`,
    `page error: ${input.pageError ?? 'none'}`,
    `persistent storage: ${flag(input.persisted)}`,
    `storage used: ${megabytes(input.usageBytes)} of ${megabytes(input.quotaBytes)}`,
    `at: ${input.at}`,
  ].join('\n');
}

/** "Chrome 144", "Edge 144", "Firefox 140", from a user-agent string (the rest is dropped). */
export function browserLabel(userAgent: string): string {
  const patterns: [string, RegExp][] = [
    ['Edge', /Edg\/(\d+)/],
    ['Firefox', /Firefox\/(\d+)/],
    ['Chrome', /Chrome\/(\d+)/],
  ];
  for (const [name, pattern] of patterns) {
    const match = pattern.exec(userAgent);
    if (match) {
      return `${name} ${match[1]}`;
    }
  }
  return 'unknown';
}
