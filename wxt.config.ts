import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

/**
 * WXT configuration. One codebase builds Chrome, Edge (Chromium) and Firefox.
 *
 * Every permission is justified in README.md → "Permissions". Keep this list minimal:
 * no host permissions, no content scripts, no remote code.
 */
export default defineConfig({
  srcDir: 'src',
  // Manifest V3 everywhere, Firefox included (WXT defaults Firefox to MV2).
  manifestVersion: 3,
  modules: ['@wxt-dev/module-react'],
  // Explicit imports only: easier to read for newcomers and for tooling.
  imports: false,
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    short_name: 'Deskercise',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    homepage_url: 'https://github.com/bastdus/Deskercise',
    permissions: ['storage', 'unlimitedStorage', 'alarms', 'notifications', 'idle', 'downloads'],
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'deskercise@bastdus.github.io',
              strict_min_version: '140.0',
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {
          // Temporal ships natively from Chrome/Edge 144.
          minimum_chrome_version: '144',
        }),
  }),
  zip: {
    artifactTemplate: '{{name}}-{{version}}-{{browser}}.zip',
    sourcesTemplate: '{{name}}-{{version}}-sources.zip',
    excludeSources: ['.output/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  },
});
