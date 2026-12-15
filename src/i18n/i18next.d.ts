import 'i18next';
import type en from '../../locales/en.json';

// Type-safe translation keys: `t('popup.title')` is checked against locales/en.json.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: {
      translation: typeof en;
    };
  }
}
