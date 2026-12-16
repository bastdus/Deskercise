import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FileTooLargeError, readTextFile, textToFile, UnreadableFileError } from './files';

const limits = { maxBytes: 1000, maxCompressedBytes: 100 };

async function* pieces(...texts: string[]) {
  yield* texts;
}

describe('text files', () => {
  it('writes pieces as a file, gzipped or not, and reads them back', async () => {
    const plain = await textToFile(pieces('{"a":', '"é"}'), { gzip: false });
    expect(plain.type).toBe('application/json');
    expect(await readTextFile(plain, limits)).toBe('{"a":"é"}');
    const gzipped = await textToFile(pieces('x'.repeat(900)), { gzip: true });
    expect(gzipped.type).toBe('application/gzip');
    expect(gzipped.size).toBeLessThan(100);
    expect(await readTextFile(gzipped, limits)).toBe('x'.repeat(900));
  });

  it('stops files that are, or inflate to, more than the caps', async () => {
    await expect(readTextFile(new Blob(['x'.repeat(1001)]), limits)).rejects.toBeInstanceOf(FileTooLargeError);
    // 100 KB of text in about 130 bytes: stopped once 1,000 bytes came out.
    const bomb = new Blob([gzipSync('x'.repeat(100_000))]);
    const roomy = { ...limits, maxCompressedBytes: 500 };
    expect(bomb.size).toBeLessThan(roomy.maxCompressedBytes);
    await expect(readTextFile(bomb, roomy)).rejects.toBeInstanceOf(FileTooLargeError);
    const big = new Blob([new Uint8Array([0x1f, 0x8b, ...new Uint8Array(200)])]);
    await expect(readTextFile(big, limits)).rejects.toBeInstanceOf(FileTooLargeError);
  });

  it('refuses broken gzip data and bytes that are not text', async () => {
    await expect(readTextFile(new Blob([new Uint8Array([0x1f, 0x8b, 1, 2, 3])]), limits)).rejects.toBeInstanceOf(
      UnreadableFileError,
    );
    await expect(readTextFile(new Blob([new Uint8Array([0xff, 0xfe, 0xfd])]), limits)).rejects.toBeInstanceOf(
      UnreadableFileError,
    );
  });
});
