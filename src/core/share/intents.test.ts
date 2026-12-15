import { describe, expect, it } from 'vitest';
import { finalText, HASHTAG, intentUrl, normaliseInstance, PROJECT_URL, SHARE_TARGETS, variantFor } from './intents';

describe('share intents', () => {
  it('always names the project, once', () => {
    expect(finalText('  Four breaks today ')).toBe(`Four breaks today ${HASHTAG} ${PROJECT_URL}`);
    const full = `Done ${HASHTAG} ${PROJECT_URL}`;
    expect(finalText(full)).toBe(full);
    expect(finalText('')).toBe(`${HASHTAG} ${PROJECT_URL}`);
  });

  it('builds a link for every target, with the text encoded', () => {
    for (const target of SHARE_TARGETS) {
      const url = intentUrl(target, 'a & b', 'mastodon.social');
      expect(url?.startsWith('https://')).toBe(true);
      expect(url).not.toContain(' ');
      expect(url).not.toContain('a & b');
    }
    expect(intentUrl('x', 'Hi')).toBe(`https://x.com/intent/post?text=${encodeURIComponent(finalText('Hi'))}`);
    expect(intentUrl('facebook', 'Hi')).toBe(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(PROJECT_URL)}`,
    );
  });

  it('accepts a Mastodon instance as people write it, and nothing else', () => {
    expect(normaliseInstance('https://Mastodon.Social/home')).toBe('mastodon.social');
    expect(normaliseInstance('@sam@fosstodon.org')).toBe('fosstodon.org');
    expect(normaliseInstance('sam@hachyderm.io')).toBe('hachyderm.io');
    expect(normaliseInstance('localhost')).toBeUndefined();
    expect(normaliseInstance('javascript:alert(1)')).toBeUndefined();
    expect(intentUrl('mastodon', 'Hi')).toBeUndefined();
    expect(intentUrl('mastodon', 'Hi', 'evil.example/path?x=')).toBe(
      `https://evil.example/share?text=${encodeURIComponent(finalText('Hi'))}`,
    );
  });

  it('picks a stable phrasing per day, and the next one on request', () => {
    expect(variantFor('2026-12-15', 3)).toBe(variantFor('2026-12-15', 3));
    expect(variantFor('2026-12-15', 3, 1)).toBe((variantFor('2026-12-15', 3) + 1) % 3);
    expect(variantFor('2026-12-15', 0)).toBe(0);
  });
});
