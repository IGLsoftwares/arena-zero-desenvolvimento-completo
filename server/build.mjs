import { build } from 'esbuild';
// Empacota o servidor + código compartilhado em um único arquivo ESM.
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: 'dist/index.js',
  packages: 'external',
  // o pacote compartilhado é código-fonte TypeScript: deve ser empacotado
  alias: { '@arena-zero/shared': '../shared/src/index.ts' },
  sourcemap: true,
  logLevel: 'info',
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
