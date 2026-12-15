/**
 * Fail if a production dependency uses a licence outside the permissive allowlist.
 * Development tools (Playwright, web-ext, axe…) are not shipped and are not checked here.
 */
import { execFileSync } from 'node:child_process';

const ALLOWED = new Set(['MIT', 'Apache-2.0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD']);

const output = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json'], { encoding: 'utf8' });
const byLicense = JSON.parse(output) as Record<string, { name: string }[]>;

const offenders = Object.entries(byLicense).filter(([license]) => !ALLOWED.has(license));
if (offenders.length > 0) {
  console.error('✖ Production dependencies with licences outside the allowlist:');
  for (const [license, packages] of offenders) {
    console.error(`  ${license}: ${packages.map((pkg) => pkg.name).join(', ')}`);
  }
  console.error(`Allowed: ${[...ALLOWED].join(', ')}. See CONTRIBUTING.md → "Dependencies".`);
  process.exit(1);
}
const count = Object.values(byLicense).reduce((total, packages) => total + packages.length, 0);
console.log(`✔ ${count} production packages, all with permissive licences.`);
