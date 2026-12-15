import type { TFunction } from 'i18next';
import type { ImportIssue } from '@/core/exchange/parse';

/** Fields that have a label in the editors; other paths are shown as they are written. */
const FIELD_LABELS = {
  name: 'library.fields.name',
  instructions: 'library.fields.instructions',
  safetyNote: 'library.fields.safetyNote',
  description: 'library.fields.description',
  measure: 'library.fields.measure',
  perSide: 'library.fields.perSide',
  difficulty: 'library.fields.difficulty',
  bodyZone: 'library.fields.bodyZone',
  secondaryZones: 'library.fields.secondaryZones',
  discreet: 'library.fields.discreet',
  position: 'library.fields.position',
  equipment: 'library.fields.equipment',
  tags: 'library.fields.tags',
  restSeconds: 'library.fields.restSeconds',
  accent: 'library.fields.accent',
  steps: 'library.fields.steps',
  translations: 'share.issues.translations',
} as const;

/**
 * One readable line per problem: "Exercise 3 “Neck rolls” › Instructions: is too long (at most
 * 1000 characters)". Names come from the file and are shown as plain text, never as HTML.
 */
export function issueMessage(t: TFunction, issue: ImportIssue): string {
  const parts: string[] = [];
  if (issue.item) {
    let where = t(`share.issues.${issue.item.kind}`);
    if (issue.item.position !== undefined) {
      where += ` ${issue.item.position}`;
    }
    if (issue.item.name) {
      const name = issue.item.name.length > 40 ? `${issue.item.name.slice(0, 39)}…` : issue.item.name;
      where += ` ${t('share.issues.quoted', { name })}`;
    }
    parts.push(where);
  }
  if (issue.field) {
    const [first = ''] = issue.field.split('.');
    const label = Object.hasOwn(FIELD_LABELS, first) ? FIELD_LABELS[first as keyof typeof FIELD_LABELS] : undefined;
    // Editor labels may end with a hint in brackets ("(optional)", "(up to 3)"): drop it here.
    parts.push(label ? t(label, { max: issue.params?.max ?? '', count: 0 }).replace(/\s*\(.*\)$/, '') : issue.field);
  }
  const message = t(`share.issues.messages.${issue.key}`, {
    ...issue.params,
    defaultValue: t('share.issues.messages.invalid'),
  });
  return parts.length > 0 ? `${parts.join(' › ')}: ${message}` : message;
}
