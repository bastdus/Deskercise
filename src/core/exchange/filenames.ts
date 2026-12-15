const TRANSLITERATIONS: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ł: 'l', þ: 'th' };
const COMBINING_MARKS = /[\u0300-\u036f]/g;

/**
 * ASCII kebab-case slug of a name: diacritics stripped, at most `maxLength` characters, cut at a
 * word boundary when possible. Returns an empty string when nothing usable is left.
 */
export function slugify(name: string, maxLength = 40): string {
  const slug = name
    .toLowerCase()
    .replace(/[ßæœøđłþ]/g, (letter) => TRANSLITERATIONS[letter] ?? letter)
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug.length <= maxLength) {
    return slug;
  }
  const cut = slug.slice(0, maxLength + 1);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 0 ? cut.slice(0, lastDash) : slug.slice(0, maxLength)).replace(/-+$/g, '');
}

/** `deskercise-program-leg-burner.json`, falling back to the type when the name has no usable letters. */
export function shareFileName(type: string, name: string): string {
  const slug = slugify(name);
  return slug ? `deskercise-${type}-${slug}.json` : `deskercise-${type}.json`;
}
