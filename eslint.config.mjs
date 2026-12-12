import js from '@eslint/js';
import globals from 'globals';

const modules = {ecmaVersion: 2024, sourceType: 'module'};

export default [
  {ignores: ['js/vendor/**', 'node_modules/**', 'e2e/.work/**']},
  js.configs.recommended,
  {
    files: ['js/**/*.js'],
    languageOptions: {...modules, globals: {...globals.browser, ...globals.worker}}
  },
  {
    files: ['tests/**/*.js', 'sw.js'],
    languageOptions: {...modules, globals: {...globals.node, ...globals.browser, ...globals.serviceworker}}
  },
  {
    rules: {
      'no-unused-vars': ['error', {ignoreRestSiblings: true}],
      eqeqeq: ['error', 'always', {null: 'ignore'}],
      'prefer-const': 'error',
      'no-var': 'error',
      'no-shadow': 'error',
      'no-empty': 'error',
      'no-else-return': 'error',
      'no-lonely-if': 'error',
      'no-nested-ternary': 'warn',
      'no-useless-return': 'error',
      'no-unneeded-ternary': 'error',
      // Size limits: keep functions small enough to read and test.
      complexity: ['warn', 15],
      'max-depth': ['warn', 4],
      'max-params': ['warn', 6],
      'max-lines-per-function': ['warn', {max: 60, skipBlankLines: true, skipComments: true}],
      'max-len': [
        'error',
        {
          code: 120,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
          ignoreRegExpLiterals: true
        }
      ]
    }
  }
];
