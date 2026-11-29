// @ts-check
import js from '@eslint/js';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

/**
 * Shared ESLint config for Node/TypeScript packages.
 *
 * Besides the usual strict TypeScript rules it enforces the API's layering: dependencies point inward only.
 *   routes -> controller -> service -> repository, and a service never knows about HTTP.
 */
export function nodeConfig({ tsconfigRootDir }) {
  return tseslint.config(
    { ignores: ['dist/**', 'coverage/**', 'node_modules/**', '*.config.*'] },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    security.configs.recommended,
    {
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir } },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/consistent-type-imports': [
          'error',
          { fixStyle: 'inline-type-imports' },
        ],
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
        '@typescript-eslint/no-non-null-assertion': 'error',
        'no-console': 'error',
        eqeqeq: ['error', 'always'],
        'no-eval': 'error',
        'no-implied-eval': 'error',
        'no-new-func': 'error',
        // Query strings are never built from template literals: use the query builder / bound parameters.
        'no-restricted-syntax': [
          'error',
          {
            selector: "TaggedTemplateExpression[tag.name='sql.unsafe']",
            message: 'Never run unsafe SQL. Use bound parameters.',
          },
        ],
        // object[key] is flagged by the security plugin whenever key is a variable; typed code makes it noisy.
        'security/detect-object-injection': 'off',
      },
    },
    // Layering rules.
    {
      files: ['**/*.service.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              { group: ['express', 'express/*'], message: 'Services must not know about HTTP.' },
              {
                group: [
                  '@prisma/client',
                  '@prisma/client/*',
                  '**/db/generated',
                  '**/db/generated/*',
                  '**/platform/db/prisma',
                ],
                message:
                  'Services get a Tx from the unit of work and call repositories; Prisma stays inside *.repository.ts.',
              },
              {
                group: ['**/*.controller', '**/*.routes'],
                message: 'Services must not import controllers or routes.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['**/*.controller.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: [
                  '**/*.repository',
                  '@prisma/client',
                  '@prisma/client/*',
                  '**/db/generated',
                  '**/db/generated/*',
                  '**/platform/db/prisma',
                ],
                message: 'Controllers talk to services, never to the database.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['**/*.repository.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['express', 'express/*', '**/*.service', '**/*.controller', '**/*.routes'],
                message: 'Repositories only do persistence.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['**/*.test.ts', '**/test/**'],
      rules: {
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/no-unsafe-assignment': 'off',
        '@typescript-eslint/no-unsafe-member-access': 'off',
      },
    },
  );
}
