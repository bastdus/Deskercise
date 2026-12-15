/**
 * Create a new built-in exercise or program file with a fresh UUIDv7:
 *   pnpm data:new exercise "Neck side tilt"
 *   pnpm data:new program "Morning wake-up"
 * Then fill in the TODOs and run `pnpm check:data`. See docs/CONTENT_GUIDE.md.
 */
import { access, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { slugify } from '../src/core/exchange/filenames';
import { SUPPORTED_LANGUAGES } from '../src/core/i18n/languages';
import { createIdGenerator } from '../src/core/ids/uuid';
import { schemaUrl } from '../src/core/schemas/envelope';
import { systemClock } from '../src/core/time/clock';
import { instantToIso } from '../src/core/time/instant';

const [kind, name] = process.argv.slice(2);
if ((kind !== 'exercise' && kind !== 'program') || !name || !slugify(name)) {
  console.error('Usage: pnpm data:new <exercise|program> "English name"');
  process.exit(1);
}

const now = instantToIso(systemClock.now());
const id = createIdGenerator(systemClock)();
const otherLanguages = SUPPORTED_LANGUAGES.filter((language) => language !== 'en');
const header = {
  ...(kind === 'exercise' ? { $schema: schemaUrl('exercise') } : {}),
  format: 'deskercise',
  schemaVersion: 1,
  type: kind,
  exportedAt: now,
  appVersion: '0.0.0',
  author: {},
};

const data =
  kind === 'exercise'
    ? {
        exercise: {
          id,
          createdAt: now,
          updatedAt: now,
          name,
          instructions: 'TODO: step 1.\nTODO: step 2.\nTODO: last step. Stop if it hurts.',
          measure: { kind: 'duration', seconds: 30 },
          perSide: false,
          difficulty: 1,
          bodyZone:
            'TODO: neck | shoulders | upper-back | lower-back | chest | arms | wrists-hands | core | hips | legs | ankles-feet | eyes | full-body',
          secondaryZones: [],
          discreet: false,
          position: 'TODO: seated | standing | either',
          equipment: [],
          tags: [],
          translations: Object.fromEntries(
            otherLanguages.map((language) => [language, { name: 'TODO', instructions: 'TODO' }]),
          ),
        },
      }
    : {
        program: {
          id,
          createdAt: now,
          updatedAt: now,
          name,
          description: 'TODO: one short sentence.',
          steps: [{ exerciseId: 'TODO: id of a built-in exercise (see data/exercises)' }],
          restSeconds: 5,
          tags: [],
          accent: 'green',
          translations: Object.fromEntries(
            otherLanguages.map((language) => [language, { name: 'TODO', description: 'TODO' }]),
          ),
        },
      };

const path = resolve(import.meta.dirname, '..', 'data', `${kind}s`, `${slugify(name)}.json`);
if (
  await access(path).then(
    () => true,
    () => false,
  )
) {
  console.error(`✖ ${path} already exists.`);
  process.exit(1);
}
await writeFile(path, `${JSON.stringify({ ...header, data }, null, 2)}\n`);
console.log(`✔ Created ${path}\n  Fill in the TODOs, then run \`pnpm check:data\`.`);
