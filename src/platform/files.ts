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
