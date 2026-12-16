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

/**
 * The same check for large files (backups): an explicit stack instead of recursion, paths built
 * only for containers and problems, and it stops after `max` problems. `allowedKeys` are field
 * names of the format itself that look like media words (`sounds` in settings); their values
 * are still checked.
 */
export function firstMediaProblems(
  value: unknown,
  { max = 5, allowedKeys = new Set<string>() }: { max?: number; allowedKeys?: ReadonlySet<string> } = {},
): MediaProblem[] {
  const problems: MediaProblem[] = [];
  const join = (parent: string, key: string | number) =>
    typeof key === 'number' ? `${parent}[${key}]` : parent ? `${parent}.${key}` : key;
  // Rows repeat the same few keys: look each one up once.
  const mediaKeys = new Map<string, boolean>();
  const isMediaKey = (key: string) => {
    let media = mediaKeys.get(key);
    if (media === undefined) {
      media = !allowedKeys.has(key) && looksLikeMediaKey(key);
      mediaKeys.set(key, media);
    }
    return media;
  };
  const stack: [unknown, string, string | number][] = [[value, '', '']];
  while (stack.length > 0 && problems.length < max) {
    const [current, parent, key] = stack.pop() as [unknown, string, string | number];
    if (typeof current === 'string') {
      if (!isTextOnly(current)) {
        problems.push({ path: join(parent, key), reason: 'media-text' });
      }
    } else if (typeof current === 'object' && current !== null) {
      const path = key === '' ? parent : join(parent, key);
      if (Array.isArray(current)) {
        for (let index = current.length - 1; index >= 0; index--) {
          stack.push([current[index], path, index]);
        }
      } else {
        for (const [childKey, child] of Object.entries(current)) {
          if (isMediaKey(childKey)) {
            problems.push({ path: join(path, childKey), reason: 'media-field' });
          } else {
            stack.push([child, path, childKey]);
          }
        }
      }
    }
  }
  return problems.slice(0, max);
}
