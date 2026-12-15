import { afterEach, describe, expect, it } from 'vitest';
import { command, createProfile, deleteProfiles } from '../../../tests/fixtures/background';
import { loadBuiltins } from '../builtins';

afterEach(deleteProfiles);

const draft = {
  name: 'Wrist circles',
  instructions: 'Circle both wrists slowly.',
  measure: { kind: 'duration', seconds: 30 },
  difficulty: 1,
  bodyZone: 'wrists-hands',
  discreet: true,
  position: 'either',
};

async function started() {
  const profile = createProfile();
  const { app, db } = profile.start();
  await app.ensureReady();
  return { profile, app, db };
}

function ok<T>(response: { ok: true; result: T } | { ok: false; error: unknown }): T {
  if (!response.ok) {
    throw new Error(`command failed: ${JSON.stringify(response.error)}`);
  }
  return response.result;
}

describe('exercises', () => {
  it('creates, edits and deletes a user exercise', async () => {
    const { app, db, profile } = await started();
    const { id } = ok(await command(app, 'exercise.save', { exercise: draft }));
    expect(await db.exercises.get(id)).toMatchObject({ name: 'Wrist circles', origin: 'user' });

    profile.clock.advance(1000);
    ok(await command(app, 'exercise.save', { id, exercise: { ...draft, name: 'Wrist rolls' } }));
    expect((await db.exercises.get(id))?.name).toBe('Wrist rolls');

    ok(await command(app, 'exercise.delete', { id }));
    expect((await db.exercises.get(id))?.deletedAt).toBeDefined();
    expect(await command(app, 'exercise.delete', { id })).toMatchObject({
      ok: false,
      error: { messageKey: 'errors.exerciseNotFound' },
    });
  });

  it('marks an edited built-in so app updates leave it alone', async () => {
    const { app, db } = await started();
    const [builtin] = loadBuiltins().exercises;
    if (!builtin) {
      throw new Error('built-ins expected');
    }
    const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = builtin;
    ok(await command(app, 'exercise.save', { id: builtin.id, exercise: { ...fields, difficulty: 3 } }));
    expect(await db.exercises.get(builtin.id)).toMatchObject({ origin: 'builtin', userModified: true, difficulty: 3 });
  });

  it('refuses to delete an exercise that a program uses', async () => {
    const { app } = await started();
    const program = loadBuiltins().programs[0];
    const used = program?.steps[0]?.exerciseId ?? '';
    const response = await command(app, 'exercise.delete', { id: used });
    expect(response).toMatchObject({ ok: false, error: { code: 'invalid', messageKey: 'errors.exerciseInUse' } });
  });

  it('rejects invalid drafts and unknown ids', async () => {
    const { app } = await started();
    expect(await command(app, 'exercise.save', { exercise: { ...draft, name: '' } })).toMatchObject({ ok: false });
    expect(
      await command(app, 'exercise.save', { id: '0199a8e0-0000-7000-8000-00000000dead', exercise: draft }),
    ).toMatchObject({ ok: false, error: { messageKey: 'errors.exerciseNotFound' } });
  });
});

describe('programs', () => {
  it('creates a program from existing exercises and manages the rotation', async () => {
    const { app, db } = await started();
    const { id: exerciseId } = ok(await command(app, 'exercise.save', { exercise: draft }));
    const { id } = ok(
      await command(app, 'program.save', { program: { name: 'Wrists', steps: [{ exerciseId }, { exerciseId }] } }),
    );
    expect(await db.programs.get(id)).toMatchObject({ restSeconds: 5, accent: 'green', origin: 'user' });

    const before = (await db.settings.get('settings'))?.programs.activeIds ?? [];
    const { activeIds } = ok(await command(app, 'program.setActive', { id, active: true }));
    expect(activeIds).toEqual([...before, id]);

    ok(await command(app, 'program.delete', { id }));
    expect((await db.settings.get('settings'))?.programs.activeIds).toEqual(before);
    expect((await db.programs.get(id))?.deletedAt).toBeDefined();
  });

  it('refuses steps that point to missing or deleted exercises', async () => {
    const { app } = await started();
    const { id: exerciseId } = ok(await command(app, 'exercise.save', { exercise: draft }));
    ok(await command(app, 'exercise.delete', { id: exerciseId }));
    expect(await command(app, 'program.save', { program: { name: 'Broken', steps: [{ exerciseId }] } })).toMatchObject({
      ok: false,
      error: { messageKey: 'errors.unknownExercise' },
    });
  });

  it('keeps at least one program in the rotation', async () => {
    const { app, db } = await started();
    const active = (await db.settings.get('settings'))?.programs.activeIds ?? [];
    for (const id of active.slice(1)) {
      ok(await command(app, 'program.setActive', { id, active: false }));
    }
    const last = active[0] ?? '';
    expect(await command(app, 'program.setActive', { id: last, active: false })).toMatchObject({
      ok: false,
      error: { messageKey: 'errors.lastActiveProgram' },
    });
    expect(await command(app, 'program.delete', { id: last })).toMatchObject({
      ok: false,
      error: { messageKey: 'errors.lastActiveProgram' },
    });
  });
});
