/**
 * Text produced piece by piece → a file, gzipped on the way when asked (`CompressionStream`, in
 * every supported browser, pages and service worker alike). Pieces are pulled one at a time, so
 * the uncompressed text never sits in memory whole.
 */
export async function textToFile(chunks: AsyncIterable<string>, options: { gzip: boolean }): Promise<Blob> {
  const iterator = chunks[Symbol.asyncIterator]();
  const text = new ReadableStream<string>({
    async pull(controller) {
      const { value, done } = await iterator.next();
      if (done) {
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });
  const bytes = text.pipeThrough(new TextEncoderStream());
  const body = options.gzip ? bytes.pipeThrough(new CompressionStream('gzip')) : bytes;
  const type = options.gzip ? 'application/gzip' : 'application/json';
  return new Response(body, { headers: { 'content-type': type } }).blob();
}

export class FileTooLargeError extends Error {
  override readonly name = 'FileTooLargeError';
}

export class UnreadableFileError extends Error {
  override readonly name = 'UnreadableFileError';
}

/**
 * Read a text file that may be gzipped (it starts with `1f 8b`), within byte caps: the file
 * itself, and the text once decompressed, counted while streaming so a small file that inflates
 * enormously (a zip bomb) is stopped early (docs/JSON_FORMAT.md §8).
 */
export async function readTextFile(
  file: Blob,
  limits: { maxBytes: number; maxCompressedBytes: number },
): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const gzipped = head[0] === 0x1f && head[1] === 0x8b;
  if (file.size > (gzipped ? limits.maxCompressedBytes : limits.maxBytes)) {
    throw new FileTooLargeError(`File larger than allowed (${file.size} bytes)`);
  }
  const bytes = gzipped ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file.stream();
  const reader = bytes.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const parts: string[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > limits.maxBytes) {
        await reader.cancel();
        throw new FileTooLargeError(`Text larger than allowed (over ${limits.maxBytes} bytes)`);
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
  } catch (error) {
    if (error instanceof FileTooLargeError) {
      throw error;
    }
    // Broken gzip data, or bytes that are not UTF-8 text.
    throw new UnreadableFileError(error instanceof Error ? error.message : 'Unreadable file');
  }
  return parts.join('');
}
