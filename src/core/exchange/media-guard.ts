import { isTextOnly } from '../schemas/text';

/** Words that make a property name look like media (docs/JSON_FORMAT.md §8, the media guard). */
const MEDIA_WORDS = new Set([
  'image',
  'images',
  'img',
  'icon',
  'icons',
  'thumbnail',
  'thumbnails',
  'thumb',
  'picture',
  'pictures',
  'pic',
  'photo',
  'photos',
  'avatar',
  'gif',
  'gifs',
  'video',
  'videos',
  'audio',
  'sound',
  'sounds',
  'media',
  'cover',
  'banner',
  'logo',
  'poster',
  'sprite',
  'svg',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'mp3',
  'mp4',
]);

/** Split `coverImage`, `cover_image` or `cover-image` into lowercase words. */
function words(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

export function looksLikeMediaKey(key: string): boolean {
  return words(key).some((word) => MEDIA_WORDS.has(word));
}

export interface MediaProblem {
  path: string;
  reason: 'media-field' | 'media-text';
}

/**
 * Scan the raw JSON, before validation strips unknown fields: a file that carries media anywhere
 * is rejected as a whole. Deskercise files are text only.
 */
export function findMediaProblems(value: unknown, path = ''): MediaProblem[] {
  if (typeof value === 'string') {
    return isTextOnly(value) ? [] : [{ path, reason: 'media-text' }];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findMediaProblems(item, `${path}[${index}]`));
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path ? `${path}.${key}` : key;
    return looksLikeMediaKey(key)
      ? [{ path: childPath, reason: 'media-field' as const }]
      : findMediaProblems(child, childPath);
  });
}
