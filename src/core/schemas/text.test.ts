import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isTextOnly, plainText } from './text';

const name = plainText(20);
const instructions = plainText(200, { multiline: true });
const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

describe('plainText', () => {
  it('normalises to NFC, trims and unifies line breaks', () => {
    expect(name.parse('  Cafe\u0301  ')).toBe('Café');
    expect(instructions.parse('Step 1\r\nStep 2\rStep 3\n')).toBe('Step 1\nStep 2\nStep 3');
  });

  it('enforces the length after normalisation', () => {
    expect(name.safeParse('   ').success).toBe(false);
    expect(name.safeParse('x'.repeat(21)).success).toBe(false);
    expect(name.safeParse(`  ${'x'.repeat(20)}  `).success).toBe(true);
  });

  it('rejects control and bidi override characters', () => {
    expect(messages(name.safeParse('Tab\there'))).toContain('text.forbiddenCharacters');
    expect(messages(name.safeParse('Two\nlines'))).toContain('text.forbiddenCharacters');
    expect(messages(name.safeParse('evil\u202Etxt'))).toContain('text.forbiddenCharacters');
    expect(messages(instructions.safeParse('isolate\u2066x'))).toContain('text.forbiddenCharacters');
    expect(instructions.safeParse('Two\nlines').success).toBe(true);
  });

  it('rejects embedded media', () => {
    expect(messages(instructions.safeParse('See data:image/png;base64,AAAA'))).toContain('text.mediaNotAllowed');
  });

  it('is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (input) => {
        const first = instructions.safeParse(input);
        if (first.success) {
          expect(instructions.parse(first.data)).toBe(first.data);
        }
      }),
    );
  });
});

describe('isTextOnly', () => {
  it('accepts ordinary text, including plain links', () => {
    expect(isTextOnly('Stand up. More at https://example.org/guide')).toBe(true);
    expect(isTextOnly('A photo of my desk')).toBe(true);
  });

  it('flags data URIs, media URLs and base64 blobs', () => {
    expect(isTextOnly('data:image/gif;base64,R0lGOD')).toBe(false);
    expect(isTextOnly('DATA:text/html,<b>hi</b>')).toBe(false);
    expect(isTextOnly('https://cdn.example.org/pic.PNG')).toBe(false);
    expect(isTextOnly('watch https://example.org/v/clip.mp4?t=3 now')).toBe(false);
    expect(isTextOnly('A'.repeat(128))).toBe(false);
    expect(isTextOnly('A'.repeat(127))).toBe(true);
  });
});
