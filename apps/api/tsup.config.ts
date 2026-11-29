import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  // Workspace packages ship as TypeScript source, so they are bundled in; everything else stays external.
  noExternal: [/^@stride\//],
});
