import { z } from './zod';

/**
 * Every user-visible text in Deskercise data is plain text: NFC-normalised, trimmed, with no
 * control or bidi-override characters, and no embedded media (data URIs, image/video URLs,
 * base64 blobs). Imported text is never rendered as HTML anyway; these rules keep files
 * readable, text-only and free of display tricks.
 */

// Allowed characters, as patterns so they also appear in the published JSON Schemas.
// Excluded: C0 controls, DEL, bidi embeddings/overrides (U+202A–202E) and isolates (U+2066–2069).
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what we reject.
const SINGLE_LINE = /^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/;
// Same, but line feeds are allowed.
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what we reject.
const MULTI_LINE = /^[^\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/;

const DATA_URI = /\bdata:[\w.+-]+\/[\w.+-]+[;,]/i;
const MEDIA_URL =
  /\bhttps?:\/\/\S+?\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico|tiff?|heic|mp4|webm|mov|m4v|avi|mkv|mp3|wav|ogg|oga|flac|m4a)(?:[?#]\S*)?(?=\s|$)/i;
const BASE64_RUN = /[A-Za-z0-9+/]{128,}/;

/** True when a string contains no media reference (data URI, media URL or base64 blob). */
export function isTextOnly(value: string): boolean {
  return !DATA_URI.test(value) && !MEDIA_URL.test(value) && !BASE64_RUN.test(value);
}

export interface PlainTextOptions {
  /** Allow line breaks (instructions). */
  multiline?: boolean;
}

export function plainText(maxLength: number, options: PlainTextOptions = {}) {
  return z
    .string()
    .overwrite((value) => value.replace(/\r\n?/g, '\n'))
    .normalize('NFC')
    .trim()
    .min(1, { error: 'text.empty' })
    .max(maxLength, { error: 'text.tooLong' })
    .regex(options.multiline ? MULTI_LINE : SINGLE_LINE, { error: 'text.forbiddenCharacters' })
    .refine(isTextOnly, { error: 'text.mediaNotAllowed' });
}
