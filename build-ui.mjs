import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('./', import.meta.url);
const licenses = [
  ['ThreeUI orbital renderer', 'components/ui/orbital-sphere-utils/LICENSE'],
  ['tailwind-merge', 'node_modules/tailwind-merge/LICENSE.md'],
  ['clsx', 'node_modules/clsx/license'],
  ...['react', 'react-dom', 'scheduler', 'three', 'tailwindcss'].map(name => [name, 'node_modules/' + name + '/LICENSE']),
];
const notices = await Promise.all(licenses.map(async ([name, path]) =>
  name + '\n' + (await readFile(new URL(path, root), 'utf8')).trim(),
));

await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['source/ui/orbital-sphere-entry.tsx'],
  outfile: 'source/ui/orbital-sphere.js',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: '/*! Bundled component license notices\n\n' + notices.join('\n\n') + '\n*/' },
});
