import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));

await build({
  entryPoints: ['src/index.ts', 'src/setup-servidor.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  // Only our own TypeScript goes into the bundle. npm packages come from node_modules.
  external: Object.keys(dependencies).filter((nome) => nome !== '@cbb/shared'),
});
