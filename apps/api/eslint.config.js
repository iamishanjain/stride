import { nodeConfig } from '@stride/config-eslint';

export default [
  { ignores: ['src/platform/db/generated/**'] },
  ...nodeConfig({ tsconfigRootDir: import.meta.dirname }),
];
