import { afterEach, describe, expect, it } from 'vitest';
import { command, createProfile, deleteProfiles } from '../../../tests/fixtures/background';
import { EXERCISE_ID, PROGRAM_ID, programFile } from '../../../tests/fixtures/exchange';

afterEach(deleteProfiles);

describe('importing share files', () => {
  it('adds a friend program with its exercises, once', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    const text = JSON.stringify(programFile());
    const first = await command(app, 'exchange.import', { text, choices: {} });
    // The file's chair squats is an older version of a built-in exercise: skipped by default.
    expect(first).toMatchObject({ ok: true, result: { counts: { added: 2, skipped: 1 } } });
    expect(await db.programs.get(PROGRAM_ID)).toMatchObject({ origin: 'imported', name: 'Leg Burner' });

    const again = await command(app, 'exchange.import', { text, choices: {} });
    expect(again).toMatchObject({ ok: true, result: { counts: { added: 0, skipped: 3 } } });
  });

  it('keeps both versions when asked', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await command(app, 'exchange.import', { text: JSON.stringify(programFile()), choices: {} });
    const newer = programFile();
    const program = (newer.data as { program: Record<string, unknown> }).program;
    program.updatedAt = '2026-12-20T00:00:00.000Z';
    program.restSeconds = 10;
    const response = await command(app, 'exchange.import', {
      text: JSON.stringify(newer),
      choices: { [`program:${PROGRAM_ID}`]: 'keep-both' },
    });
    expect(response).toMatchObject({ ok: true, result: { counts: { copied: 1 } } });
    const names = (await db.programs.toArray()).map((row) => row.name);
    expect(names).toEqual(expect.arrayContaining(['Leg Burner', 'Leg Burner (2)']));
    expect((await db.exercises.get(EXERCISE_ID))?.origin).toBe('builtin');
  });

  it('refuses invalid files without writing anything', async () => {
    const profile = createProfile();
    const { app, db } = profile.start();
    await app.ensureReady();
    const before = await db.programs.count();
    const response = await command(app, 'exchange.import', { text: '{"format":"deskercise"}', choices: {} });
    expect(response).toMatchObject({ ok: false, error: { messageKey: 'errors.invalidFile' } });
    expect(await db.programs.count()).toBe(before);
  });
});
