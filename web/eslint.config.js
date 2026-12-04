// ESLint (audit S2): the recommended JavaScript and TypeScript rules, and the rules of hooks. Formatting is Prettier's
// (.prettierrc.json, 120 columns), so no rule here is about layout. Run: npm run lint
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'public/', 'src/fonts/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      // effects here often list only the value that should re-run them (an open state, a route); the rest are read through refs
      'react-hooks/exhaustive-deps': 'off',
      // MapLibre's style expressions and a few JSON readers are untyped; tsc's strict mode covers the rest
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  // smoke.mjs hands functions to the browser (page.evaluate), so it reads both sets of names
  { files: ['scripts/smoke.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
)
