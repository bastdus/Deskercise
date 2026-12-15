import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { programFile } from '../../tests/fixtures/exchange';
import { buildJsonSchemas } from './json-schemas';

const root = resolve(import.meta.dirname, '../..');
const schemas = buildJsonSchemas();
const ajv = new Ajv2020({ strict: true, validateFormats: false, allErrors: true });
for (const schema of schemas.values()) {
  ajv.addSchema(schema);
}
const validator = (file: string) => {
  const validate = ajv.getSchema(`https://bastdus.github.io/Deskercise/schemas/v1/${file}`);
  if (!validate) {
    throw new Error(`No schema ${file}`);
  }
  return (value: unknown) =>
    validate(value) ? [] : (validate.errors ?? []).map((error) => `${error.instancePath} ${error.message}`);
};

describe('public JSON Schemas', () => {
  it('cover every file type and compile in strict mode', () => {
    expect([...schemas.keys()].sort()).toEqual(
      ['backup', 'challenge', 'deskercise', 'exercise', 'exercises', 'program', 'programs'].map(
        (name) => `${name}.schema.json`,
      ),
    );
    for (const schema of schemas.values()) {
      expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    }
  });

  it('accept every built-in exercise', () => {
    const validate = validator('exercise.schema.json');
    const dir = resolve(root, 'data/exercises');
    for (const file of readdirSync(dir)) {
      expect(validate(JSON.parse(readFileSync(resolve(dir, file), 'utf8'))), file).toEqual([]);
    }
  });

  it('agree with Zod on a shared program', () => {
    expect(validator('program.schema.json')(programFile())).toEqual([]);
    expect(validator('deskercise.schema.json')(programFile())).toEqual([]);
  });

  it('are strict about unknown properties and invalid values', () => {
    const file = programFile() as { data: { program: Record<string, unknown> } };
    const withImage = { ...file, data: { ...file.data, program: { ...file.data.program, image: 'cover.png' } } };
    expect(validator('program.schema.json')(withImage)).toContain('/data/program must NOT have additional properties');
    expect(validator('program.schema.json')({ ...file, schemaVersion: 2 })).not.toEqual([]);
  });
});
