import js from '@eslint/js'
import svelte from 'eslint-plugin-svelte'
import globals from 'globals'

export default [
  { ignores: ['dist/', '.wrangler/', 'drizzle/', 'coverage/'] },
  js.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ['**/*.{js,jsx,svelte}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/client/**'],
    languageOptions: { globals: { ...globals.browser, __APP_VERSION__: 'readonly', __PDFJS_ASSETS__: 'readonly' } },
  },
  {
    files: ['src/server/**', 'src/db/**', 'src/shared/**'],
    languageOptions: { globals: { ...globals.serviceworker, __APP_VERSION__: 'readonly' } },
  },
  {
    files: ['*.js', 'scripts/**/*.js', 'src/**/*.test.{js,jsx}', 'src/server/test-env.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright specs run in Node but pass functions to page.evaluate(), which run in the page.
    files: ['e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]
