/**
 * Fixed keys shared by the background and the pages. Kept free of Zod so pages that only read
 * the database do not bundle the schemas.
 */
export const SETTINGS_ROW_ID = 'settings';
