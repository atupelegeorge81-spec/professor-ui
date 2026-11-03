'use strict';
const path = require('node:path');
const { build } = require('esbuild');

const root = path.resolve(__dirname, '..');
build({
  entryPoints: [path.join(root, 'client', 'firebase-auth.js')],
  outfile: path.join(root, 'web', 'assets', 'js', 'lib', 'firebase-auth.js'),
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: true,
  sourcemap: false,
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
}).catch(() => { process.exitCode = 1; });
