/** Where the project lives: linked from every shared text and card. */
export const PROJECT_URL = 'https://github.com/bastdus/Deskercise';
export const PROJECT_LINK_LABEL = 'github.com/bastdus/Deskercise';
export const HASHTAG = '#Deskercise';

export const SHARE_TARGETS = [
  'linkedin',
  'x',
  'bluesky',
  'threads',
  'facebook',
  'whatsapp',
  'reddit',
  'mastodon',
] as const;
export type ShareTarget = (typeof SHARE_TARGETS)[number];

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i;

/** A Mastodon instance as the user typed it ("https://mastodon.social/", "@me@fosstodon.org"…), or undefined. */
export function normaliseInstance(value: string): string | undefined {
  const host = value
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^@?[^@\s/]+@/, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  return HOSTNAME.test(host) ? host : undefined;
}

/** The shared text always names the project: the hashtag and the link are added back if removed. */
export function finalText(text: string): string {
  let result = text.trim();
  if (!result.includes(HASHTAG)) {
    result = `${result} ${HASHTAG}`.trim();
  }
  if (!result.includes(PROJECT_URL)) {
    result = `${result} ${PROJECT_URL}`;
  }
  return result;
}

/**
 * The page that opens a new post with the text. These pages cannot receive an image: the image is
 * copied first and pasted by the user. Undefined for Mastodon without a valid instance.
 */
export function intentUrl(target: ShareTarget, text: string, mastodonInstance?: string): string | undefined {
  const message = encodeURIComponent(finalText(text));
  const link = encodeURIComponent(PROJECT_URL);
  switch (target) {
    case 'linkedin':
      return `https://www.linkedin.com/feed/?shareActive=true&text=${message}`;
    case 'x':
      return `https://x.com/intent/post?text=${message}`;
    case 'bluesky':
      return `https://bsky.app/intent/compose?text=${message}`;
    case 'threads':
      return `https://www.threads.net/intent/post?text=${message}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${link}`;
    case 'whatsapp':
      return `https://wa.me/?text=${message}`;
    case 'reddit':
      return `https://www.reddit.com/submit?url=${link}&title=${encodeURIComponent(text.trim())}`;
    case 'mastodon': {
      const host = mastodonInstance ? normaliseInstance(mastodonInstance) : undefined;
      return host ? `https://${host}/share?text=${message}` : undefined;
    }
    default:
      return undefined;
  }
}

/** One of several phrasings, picked from the date so a day keeps its text until the user asks for another. */
export function variantFor(date: string, variants: number, offset = 0): number {
  let hash = 0;
  for (const char of date) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return (hash + offset) % Math.max(1, variants);
}
