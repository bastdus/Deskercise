/** Builders for valid exchange-format values, shared by unit tests. Override what a test needs. */
export const EXPORTED_AT = '2026-12-15T16:42:07.000Z';
export const EXERCISE_ID = '0199a8e0-0000-7000-8000-000000000022';
export const OTHER_EXERCISE_ID = '019b2180-77aa-7b10-a9c3-5d1e2f3a4b5c';
export const PROGRAM_ID = '019b2183-5a3e-7c41-9d2f-3b8e6a0c1d22';
export const DEVICE_ID = '019a0b1c-2d3e-7f40-8152-637485960a1b';

type Json = Record<string, unknown>;

export function exerciseWire(overrides: Json = {}): Json {
  return {
    id: EXERCISE_ID,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    name: 'Chair squats',
    instructions: 'Stand in front of your chair.\nSit back slowly, then stand up.\nStop if it hurts.',
    measure: { kind: 'reps', reps: 10, secondsPerRep: 3 },
    perSide: false,
    difficulty: 2,
    bodyZone: 'legs',
    secondaryZones: ['hips', 'core'],
    discreet: false,
    position: 'standing',
    equipment: ['chair'],
    tags: ['squat', 'strength'],
    translations: { fr: { name: 'Squats sur chaise', instructions: 'Debout devant votre chaise.' } },
    ...overrides,
  };
}

export function programWire(overrides: Json = {}): Json {
  return {
    id: PROGRAM_ID,
    createdAt: '2026-12-01T09:12:44.000Z',
    updatedAt: '2026-12-15T16:40:00.000Z',
    name: 'Leg Burner',
    description: 'Five minutes to wake up your legs after a long meeting.',
    steps: [{ exerciseId: EXERCISE_ID }, { exerciseId: OTHER_EXERCISE_ID, measure: { kind: 'duration', seconds: 30 } }],
    restSeconds: 5,
    tags: ['legs', 'energy'],
    accent: 'amber',
    ...overrides,
  };
}

export function envelope(type: string, data: Json, overrides: Json = {}): Json {
  return {
    $schema: `https://bastdus.github.io/Deskercise/schemas/v1/${type}.schema.json`,
    format: 'deskercise',
    schemaVersion: 1,
    type,
    exportedAt: EXPORTED_AT,
    appVersion: '1.0.0',
    author: { nickname: 'Camille' },
    data,
    ...overrides,
  };
}

export function programFile(): Json {
  return envelope('program', {
    program: programWire(),
    exercises: [
      exerciseWire(),
      exerciseWire({
        id: OTHER_EXERCISE_ID,
        name: 'Desk wall sit',
        measure: { kind: 'duration', seconds: 20 },
        difficulty: 3,
        equipment: ['wall'],
        tags: ['strength'],
        translations: undefined,
      }),
    ],
  });
}
